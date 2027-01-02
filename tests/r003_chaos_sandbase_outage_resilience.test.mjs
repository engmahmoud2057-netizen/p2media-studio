import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ensureCreatorTables, cairoNow } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { ensureDualIntelligenceTables, executePublicWorkdayStage } from '../functions/_omega-dual-intelligence.js';
import { ensureForgeTables } from '../functions/_infrastructure/d1/forge-repository.js';
import { queueVerifiedFounderPublicWorkday } from '../functions/_omega-public-workday.js';
import { loadLatestMarwanCompetitorBrief, watchAndDissectBreakoutVideo } from '../functions/_omega-competitor-scout.js';
import { buildRoleSpecificEmployeeContext } from '../functions/_application/institution/operational-context-and-adjudication.js';
import { planBackupGeminiEmergencyAttempts } from '../functions/_domain/provider/dual-routing-policies.js';
import { buildAstraCompetitorInsights } from '../functions/_domain/astra/astra-council-projection-policy.js';
import { isTransientWorkdayPlanningFailure } from '../functions/_domain/workday/workday-policies.js';
import { eligibleStudioRevision } from '../functions/_studio-remediation.js';
import { resolveEffectiveWorkdayTopic } from '../functions/_r003-handoff-bridge.js';
import { competitorsPanel } from '../public/astra/council-views.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrap = (sql, binds = []) => ({
    bind: (...next) => wrap(sql, next),
    async first() { return raw.prepare(sql).get(...binds) ?? null; },
    async all() { return { results: raw.prepare(sql).all(...binds), success: true }; },
    async run() {
      const info = raw.prepare(sql).run(...binds);
      return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
    },
  });
  return {
    raw,
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(sql) { raw.exec(sql); },
  };
}

async function seedBaseWorkdayFixture(db, {
  sha = '057998469b174d5bc3fc38a47251e53d765aeaf0',
  date = cairoNow().date,
  innerStatus = 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
  innerError = null,
  planningRetryCount = 1,
  killSwitch = 0,
  addTask = false,
} = {}) {
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureLiveActivationTables(db);
  await ensureDualIntelligenceTables(db);
  await ensureForgeTables(db);

  const prevSha = '57a19a2209af28cb82b480e37b4a85b3076a2a4a';
  const mtgId = `CMTG-PUB:tamanina_space:${date}`;
  const stuckWdId = `WD-${sha.slice(0, 8)}-${date.replaceAll('-', '')}`;
  const staleIso = new Date(Date.now() - 25 * 60 * 1000).toISOString();

  await db.prepare(
    `UPDATE creator_channels SET youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA', auto_pilot_enabled = 1, updated_at = ?
     WHERE id = 'tamanina_space'`
  ).bind(staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, ?, 0, ?)`
  ).bind(killSwitch, staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, canary_episode_id, p0_blockers_cleared, auto_protection_active, founder_approval_ref, deployed_commit_sha, updated_at)
     VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 'EP-8B0E3E14', 1, 0, 'FOUNDER-REF', ?, ?)`
  ).bind(prevSha, staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_adaptive_risk', 'tamanina_space', 'OMG-RISK-1', 'FOUNDER_RISK_ACCEPTED', ?, ?, ?)`
  ).bind(
    `founder_live_adaptive_risk:${prevSha}`,
    JSON.stringify({ commit_sha: prevSha, kill_epoch: 0, actor: 'founder_authenticated' }),
    staleIso,
    staleIso,
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES (?, 'tamanina_space', ?, '02:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'deepseek/deepseek-v4.1-flash', ?)`
  ).bind(
    mtgId,
    date,
    JSON.stringify({ studio_state: 'HOLD_FOR_PRODUCTION_RELEASE', production_plan_approved: false, model_generated: true }),
    staleIso,
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-STUCK', 'COUNCIL_UNVERIFIED', ?, ?, ?)`
  ).bind(
    `founder-live-workday:tamanina_space:${date}`,
    JSON.stringify({
      workday_id: stuckWdId,
      date,
      commit_sha: sha,
      scheduledMeeting: mtgId,
      kill_epoch: 0,
      youtube_channel_id: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
      receipt: null,
      planning_retry_count: planningRetryCount,
    }),
    staleIso,
    staleIso,
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'live_workday_council', 'tamanina_space', 'OMG-TRC-STUCK', 'FAILED', ?, ?, ?)`
  ).bind(
    `public-audience:public-workday:council:${stuckWdId}`,
    JSON.stringify({
      status: innerStatus,
      trace_id: 'OMG-TRC-STUCK',
      ...(innerError ? { error: innerError } : {}),
    }),
    staleIso,
    staleIso,
  ).run();

  if (addTask) {
    await db.prepare(
      `INSERT INTO omega_tasks (id, channel_id, task_type, status, correlation_id, checkpoint_json, created_at, updated_at)
       VALUES ('TSK-EXIST-1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 'OMG-WD-STUCK', '{}', ?, ?)`
    ).bind(staleIso, staleIso).run();
  }

  return { sha, date, mtgId, stuckWdId };
}

test('Chaos #1: Class-based workday planning recovery unlocks COUNCIL_PROTECTED_BACKUP_UNVERIFIED & any transient failure, while failing closed on permanent errors', async () => {
  const transientCodes = [
    'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
    'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
    'FUTURE_UNKNOWN_PROVIDER_GATEWAY_502',
  ];

  for (const code of transientCodes) {
    const db = createSqliteD1();
    const { sha, date, mtgId, stuckWdId } = await seedBaseWorkdayFixture(db, { innerStatus: code, planningRetryCount: 1 });
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (String(url).includes('/dispatches')) return new Response(null, { status: 204 });
      return new Response('unexpected', { status: 500 });
    };
    try {
      const env = {
        DB: db,
        P2MEDIA_RUNTIME_ENV: 'production',
        CF_PAGES_COMMIT_SHA: sha,
        GITHUB_DISPATCH_TOKEN: 'ghp_test_token',
        GITHUB_WORKFLOW_REF: 'main',
        P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
        P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
      };
      const res = await queueVerifiedFounderPublicWorkday(env, {
        updateId: Number(date.replaceAll('-', '')),
        commitSha: sha,
        scheduledMeeting: mtgId,
      });
      assert.equal(res.ok, true, `Expected transient code ${code} to unlock workday, got: ${JSON.stringify(res)}`);
      assert.equal(res.resumed, true);

      const row = await db.prepare(`SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?`)
        .bind(`founder-live-workday:tamanina_space:${date}`).first();
      assert.equal(row.status, 'QUEUED');
      const parsed = JSON.parse(row.response_json);
      assert.equal(parsed.planning_resume_id, stuckWdId);
      assert.equal(parsed.planning_retry_count, 2);
    } finally {
      globalThis.fetch = origFetch;
    }
  }

  // Negative fail-closed cases: permanent errors, retry cap >= 4, kill switch, or already-created tasks MUST NEVER re-open!
  const blockedFixtures = [
    { label: 'SANDBASE_HTTP_400 status', opts: { innerStatus: 'SANDBASE_HTTP_400' } },
    { label: 'http_status 400 error', opts: { innerStatus: 'PROVIDER_UNVERIFIED', innerError: { http_status: 400, classification: 'SANDBASE_HTTP_400' } } },
    { label: 'DAILY_QUOTA_EXHAUSTED', opts: { innerStatus: 'DAILY_QUOTA_EXHAUSTED' } },
    { label: 'retry cap exhausted (4/4)', opts: { innerStatus: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED', planningRetryCount: 4 } },
    { label: 'kill_switch_active=1', opts: { innerStatus: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED', killSwitch: 1 } },
    { label: 'existing omega_tasks', opts: { innerStatus: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED', addTask: true } },
  ];

  for (const { label, opts } of blockedFixtures) {
    const db = createSqliteD1();
    const { sha, date, mtgId } = await seedBaseWorkdayFixture(db, opts);
    const env = {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      GITHUB_DISPATCH_TOKEN: 'ghp_test_token',
      GITHUB_WORKFLOW_REF: 'main',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    };
    const res = await queueVerifiedFounderPublicWorkday(env, {
      updateId: Number(date.replaceAll('-', '')),
      commitSha: sha,
      scheduledMeeting: mtgId,
    });
    assert.equal(res.ok, false, `Expected fail-closed block for [${label}], got: ${JSON.stringify(res)}`);
  }
});

test('Chaos #2: Under 100% SandBase 503 outage, inner live_workday_council re-claims COUNCIL_PROTECTED_BACKUP_UNVERIFIED and succeeds via fast k2 Gemini Backup (no thinking, 0 Workers AI, 0 secret leaks)', async () => {
  const db = createSqliteD1();
  const { sha, date, stuckWdId } = await seedBaseWorkdayFixture(db, {
    innerStatus: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
    planningRetryCount: 1,
  });
  const newWdId = `WD-99887766-${date.replaceAll('-', '')}`;

  const seenRequests = [];
  let workersAiCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    const apiKey = init.headers?.['x-goog-api-key'] || init.headers?.authorization || '';
    seenRequests.push({ url: u, body, apiKey });

    // Simulate 100% SandBase 503 outage (both free and paid!)
    if (u.includes('api.sandbase.ai')) {
      return new Response('upstream 503 outage', { status: 503 });
    }
    // Primary studio-free Gemini fails too
    if (apiKey === 'FAKE_PRIMARY_GEMINI_KEY') {
      return new Response('quota exceeded', { status: 429 });
    }
    // Backup key 1 on 3.8-flash returns 503 -> must rotate immediately to k2:gemini-3.7-flash WITHOUT thinking!
    if (apiKey === 'FAKE_BACKUP_KEY_1' && u.includes('gemini-3.8-flash')) {
      return new Response('temporary 503', { status: 503 });
    }
    if (apiKey === 'FAKE_BACKUP_KEY_2' && u.includes('gemini-3.7-flash')) {
      return Response.json({
        responseId: 'gem-chaos-k2-37-ok',
        candidates: [{
          finishReason: 'STOP',
          content: {
            parts: [{
              text: JSON.stringify({
                tasks: [
                  { owner_role_id: 'AGT-04', ordinal: 1, task_ar: 'كتابة هوك وسكربت حلقة الطابور بأسلوب مصري طبيعي' },
                  { owner_role_id: 'AGT-05', ordinal: 2, task_ar: 'تصميم غلاف عالي التباين بدون ذوات أرواح مولدة بالذكاء الاصطناعي', depends_on: [1] },
                ],
              }),
            }],
          },
        }],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80, totalTokenCount: 200 },
      });
    }
    return new Response('unexpected mock hit: ' + u, { status: 500 });
  };

  try {
    const env = {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
      P2MEDIA_GEMINI_VISION_ONLY: 'true',
      P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
      P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
      P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      SANDBASE_API_KEY: 'FAKE_SANDBASE_SECRET_KEY',
      GEMINI_API_KEY: 'FAKE_PRIMARY_GEMINI_KEY',
      GEMINI_API_KEY_BACKUP: 'FAKE_BACKUP_KEY_1',
      GEMINI_API_KEY_BACKUP_2: 'FAKE_BACKUP_KEY_2',
      ARENA_DB: { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) },
      AI: { run: async () => { workersAiCalled = true; return { response: '{}' }; } },
    };

    const res = await executePublicWorkdayStage(db, env, {
      stage: 'council',
      workdayId: newWdId,
      planningResumeId: stuckWdId,
      date,
      publicSubscribers: 53,
      publicVideoCount: 35,
      liveWorkday: true,
      agenda: [{ topic_ar: 'الطابور اللي واقف فيه… مش عقاب، ده ترتيب ربنا', owner_role_id: 'AGT-16' }],
    });

    assert.equal(res.ok, true, `Expected live_workday_council failover recovery to succeed, got: ${JSON.stringify(res)}`);
    assert.equal(res.provider, 'google_gemini_backup_free');
    assert.equal(res.model, 'gemini-3.7-flash');
    assert.equal(res.provider_response?.usage?.cost_usd, 0);
    assert.equal(workersAiCalled, false, 'Strict strong-provider mode must NEVER invoke Workers AI');

    // Verify Backup Gemini Flash calls NEVER sent slow thinkingConfig!
    const backupFlashCalls = seenRequests.filter((r) => r.url.includes('generativelanguage.googleapis.com') && r.url.includes('flash') && (r.apiKey === 'FAKE_BACKUP_KEY_1' || r.apiKey === 'FAKE_BACKUP_KEY_2'));
    assert.ok(backupFlashCalls.length >= 2, `Expected k1 + k2 backup Flash attempts, saw ${backupFlashCalls.length}`);
    for (const call of backupFlashCalls) {
      assert.equal(call.body?.generationConfig?.thinkingConfig, undefined, 'Workday Backup Flash must NOT send slow thinkingConfig');
    }

    // Verify Paid SandBase probe NEVER sent slow thinkingLevel='low' on live_workday_council!
    const paidCalls = seenRequests.filter((r) => r.url.includes('api.sandbase.ai') && r.body?.model === 'deepseek/deepseek-v4.1-flash');
    for (const pc of paidCalls) {
      assert.notEqual(pc.body?.reasoning?.effort, 'low', 'Paid workday probe must NOT use slow thinking');
    }

    // Zero secret leakage
    const serialized = JSON.stringify(res);
    for (const secret of ['FAKE_SANDBASE_SECRET_KEY', 'FAKE_BACKUP_KEY_1', 'FAKE_BACKUP_KEY_2', 'FAKE_PRIMARY_GEMINI_KEY']) {
      assert.equal(serialized.includes(secret), false, `Must NEVER leak ${secret}`);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Chaos #3: Backup Gemini pacing gives live_workday_council fast k1/k2 Flash cascade while preserving Studio 45s window', () => {
  const wdPlan = planBackupGeminiEmergencyAttempts({
    capability: 'live_workday_council',
    budgetLeftMs: 75000,
    strictStrongOnly: true,
    backupKeyCount: 2,
  });
  assert.equal(wdPlan.attempts[0].keyIndex, 0);
  assert.equal(wdPlan.attempts[0].model, 'gemini-3.8-flash');
  assert.equal(wdPlan.attempts[1].keyIndex, 1);
  assert.equal(wdPlan.attempts[1].model, 'gemini-3.7-flash');
  assert.equal(wdPlan.shouldUseThinking('gemini-3.8-flash', 75000), false);
  assert.equal(wdPlan.shouldUseThinking('gemini-3.7-flash', 75000), false);
  assert.ok(wdPlan.computeAttemptTimeoutMs(75000, 'gemini-3.8-flash') <= 20000, 'Flash workday attempt must stay bounded <=20s');
  assert.equal(wdPlan.maxTimeouts, 3);

  // Studio 45s window MUST remain untouched
  const studioPlan = planBackupGeminiEmergencyAttempts({
    capability: 'production_workday_episode_release',
    budgetLeftMs: 60000,
    strictStrongOnly: true,
    backupKeyCount: 2,
  });
  assert.equal(studioPlan.computeAttemptTimeoutMs(60000, 'gemini-3.8-flash'), 45000);
});

test('Chaos #4: Marwan competitor brief gives fair per-video budget so Video #2 (Maverick Vibes 320.8x) is NEVER truncated out before reaching Yara/Nour', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);

  const v1 = {
    scout_agent_id: 'AGT-02',
    video_id: 'bSxo1C66qVs',
    channel_title: 'Maverick Vibes ',
    title: 'الزوجة ليست من دمك… لكن 💛 #shorts',
    views: 160403,
    subscribers: 473,
    outlier_ratio: 320.81,
    viewing_mode: 'FULL_YOUTUBE_VIDEO_MULTIMODAL',
    hook_secret_ar: 'صدمة عاطفية في أول ثانيتين بعبارة الزوجة ليست من دمك تثير الفضول وتدفع المشاهد للبقاء لاكتشاف التناقض.',
    visual_and_design_secret_ar: 'رسوم بيانية متوهجة على خلفية داكنة تحول المفاهيم المجردة لروابط بصرية واضحة.',
    why_it_succeeded_summary_ar: 'دمج الفكرة الفلسفية العميقة مع التمثيل البصري المبسط والتحول العاطفي الذكي خلق معادلة مشاركة عالية جداً.',
    original_tamanina_angle_ar: 'تقديم قصص أو مفاهيم قرآنية عن المودة والرحمة بأسلوب التحول البصري والمفاجأة العاطفية الهادئة بدون تقليد.',
    recommended_modern_design_cue_ar: 'استخدام خلفيات داكنة دافئة مع خطوط مضيئة متحركة وخط عربي واضح يبرز الكلمات المفتاحية.',
    scouted_on_cairo_date: '2026-12-28',
  };
  const v2 = {
    scout_agent_id: 'AGT-02',
    video_id: 'q3EZD6LMhcw',
    channel_title: 'قصص وحكايات',
    title: 'إذا طابت النفس… لا تعود كما كانت 🚪 | خاطرة مؤثرة #shorts',
    views: 80325,
    subscribers: 1080,
    outlier_ratio: 74.38,
    viewing_mode: 'FULL_YOUTUBE_VIDEO_MULTIMODAL',
    hook_secret_ar: 'افتتاحية بصرية حاسمة بمنشار يقطع لوح خشب مع عبارة إذا طابت النفس تخلق فضولاً فورياً حول نقطة اللاعودة.',
    visual_and_design_secret_ar: 'استخدام استعارات بصرية مادية متسلسلة تترجم الألم النفسي المجرد إلى صور ملموسة.',
    why_it_succeeded_summary_ar: 'معادلة تجمع بين استعارة بصرية نظيفة وصوت رخيم ونص يصف الرحيل الصامت بدقة.',
    original_tamanina_angle_ar: 'تحويل الفكرة إلى زاوية طمأنينة: كيف تحمي قلبك بوضع حدود رحيمة قبل أن تنطفئ.',
    recommended_modern_design_cue_ar: 'استخدام موشن جرافيك هادئ بألوان دافئة وخط عربي واضح مع انتقالات بصرية ناعمة.',
    scouted_on_cairo_date: '2026-12-28',
  };

  await db.prepare(
    `INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES ('FRG-CMP-7363B7AF', 'competitive_lab', 'tamanina_space', 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', 103.25, ?, '2026-12-27T23:15:55.747Z')`
  ).bind(JSON.stringify(v1)).run();
  await db.prepare(
    `INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES ('FRG-CMP-7D26202F', 'competitive_lab', 'tamanina_space', 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', 107.04, ?, '2026-12-27T23:45:55.546Z')`
  ).bind(JSON.stringify(v2)).run();

  const brief = await loadLatestMarwanCompetitorBrief(db, { channelId: 'tamanina_space', limit: 2, maxChars: 920 });
  assert.ok(brief?.brief_ar, 'Expected non-empty Marwan brief');
  assert.ok(brief.brief_ar.includes('FRG-CMP-7D26202F'), 'Brief must include newest video FRG-CMP-7D26202F');
  assert.ok(brief.brief_ar.includes('FRG-CMP-7363B7AF'), 'Brief must NOT truncate Video #2 FRG-CMP-7363B7AF (320.81x)!');
  assert.ok(brief.brief_ar.includes('320.81x') || brief.brief_ar.includes('320.8x'), 'Brief must preserve 320.8x outlier ratio of Video #2');
  assert.ok(brief.brief_ar.includes('خلفيات داكنة') || brief.brief_ar.includes('متوهجة'), 'Brief must preserve visual cue of Video #2');
  assert.ok(brief.brief_ar.includes('المودة والرحمة'), 'Brief must preserve original Tamanina angle of Video #2');
  assert.ok(brief.brief_ar.length <= 920, `Brief length ${brief.brief_ar.length} exceeded maxChars 920`);

  const yaraCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-05' });
  assert.ok(yaraCtx?.marwan_viral_market_brief?.brief_ar?.includes('FRG-CMP-7363B7AF'), 'Yara (AGT-05) role context must include Video #2 FRG-CMP-7363B7AF intact!');
});

test('Chaos #5: /astra/ Competitor insights display real Arabic video titles, 320.8x metrics, secrets, and safe YouTube links (never raw viral_video_secret)', () => {
  const rows = [
    {
      id: 'FRG-CMP-7363B7AF',
      radar_type: 'competitive_lab',
      source: 'marwan_daily_youtube_scout',
      signal_kind: 'viral_video_secret',
      observed_vs_predicted: 'OBSERVED',
      score: 103.25,
      created_at: '2026-12-27T23:15:55.747Z',
      payload_json: JSON.stringify({
        video_id: 'bSxo1C66qVs',
        channel_title: 'Maverick Vibes',
        title: 'الزوجة ليست من دمك… لكن 💛 #shorts',
        views: 160403,
        subscribers: 473,
        outlier_ratio: 320.81,
        hook_secret_ar: 'صدمة عاطفية في أول ثانيتين تثير الفضول.',
        recommended_modern_design_cue_ar: 'خلفيات داكنة دافئة مع خطوط مضيئة متحركة.',
        why_it_succeeded_summary_ar: 'دمج الفكرة الفلسفية مع التمثيل البصري المبسط.',
        original_tamanina_angle_ar: 'تقديم مفاهيم قرآنية عن المودة والرحمة بدون تقليد.',
      }),
    },
    {
      id: 'FRG-CMP-MALICIOUS',
      radar_type: 'competitive_lab',
      source: 'marwan_daily_youtube_scout',
      signal_kind: 'viral_video_secret',
      observed_vs_predicted: 'OBSERVED',
      score: 50,
      created_at: '2026-12-27T22:00:00Z',
      payload_json: JSON.stringify({
        video_id: 'javascript:alert(1)',
        title: '<script>alert(1)</script> فيديو اختبار',
        why_it_succeeded_summary_ar: 'api_key=sk-1234567890123456789012345',
      }),
    },
  ];

  const items = buildAstraCompetitorInsights({ forgeRadar: rows });
  assert.equal(items.length, 2);
  const first = items[0];
  assert.equal(first.title, 'الزوجة ليست من دمك… لكن 💛 #shorts');
  assert.notEqual(first.title, 'viral_video_secret');
  assert.ok(first.metric.includes('320.8×'), `Expected 320.8× in metric, got: ${first.metric}`);
  assert.ok(first.metric.includes('160,403'), `Expected 160,403 in metric, got: ${first.metric}`);
  assert.equal(first.youtube_url, 'https://www.youtube.com/watch?v=bSxo1C66qVs');
  assert.ok(first.hook.includes('صدمة عاطفية'));
  assert.ok(first.visual.includes('خلفيات داكنة'));
  assert.ok(first.angle.includes('المودة والرحمة'));
  assert.equal(first.owner, 'مروان (AGT-02)');

  // Malicious row sanitized
  const bad = items[1];
  assert.equal(bad.youtube_url, null, 'Invalid video_id must NEVER produce a link');
  assert.equal(bad.takeaway.includes('sk-12345'), false, 'Secret pattern must be stripped');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const html = competitorsPanel({ competitors: items }, esc, () => '');
  assert.ok(html.includes('https://www.youtube.com/watch?v=bSxo1C66qVs'));
  assert.ok(html.includes('الهوك:'));
  assert.ok(html.includes('البصريات:'));
  assert.ok(html.includes('الاستفادة للقناة:'));
  assert.equal(html.includes('<script>'), false, 'HTML must be strictly XSS-escaped');
  assert.equal(html.includes('javascript:'), false, 'Must NEVER render javascript: links');
});

test('Chaos #6: Pure domain isTransientWorkdayPlanningFailure classifies transient vs permanent failures deterministically', () => {
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED' }), true);
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'DEEPSEEK_TEXT_POOL_UNAVAILABLE' }), true);
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'FUTURE_UNKNOWN_502_CODE' }), true);
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'GEMINI_OUTCOME_UNCERTAIN' }), false, 'Must preserve dedicated settled-reservation branch');
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'SANDBASE_HTTP_400' }), false);
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'DAILY_QUOTA_EXHAUSTED' }), false);
  assert.equal(isTransientWorkdayPlanningFailure({ status: 'DUAL_PROVIDERS_UNAVAILABLE', error: { http_status: 400 } }), false);
  assert.equal(isTransientWorkdayPlanningFailure(null), false);
});

test('Chaos #7: Marwan dissects voice & delivery style (zero music), delivers it to Fares (AGT-06) without truncation, and displays it in /astra/', async () => {
  // 1) watchAndDissectBreakoutVideo prompt must request voice_and_delivery_secret_ar and persist it
  let sentPrompt = '';
  const dissected = await watchAndDissectBreakoutVideo(
    { GEMINI_API_KEY_BACKUP: 'FAKE_BACKUP_KEY_1' },
    { video_id: 'bSxo1C66qVs', title: 'الزوجة ليست من دمك… لكن', channel_title: 'Maverick Vibes', views: 160403, subscribers: 473, outlier_ratio: 320.81, engagement_pct: 1.62 },
    ['تعليق رائع'],
    {
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        sentPrompt = body?.contents?.[0]?.parts?.find((p) => typeof p.text === 'string')?.text || '';
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  hook_secret_ar: 'صدمة عاطفية أول ثانيتين تثير الفضول.',
                  visual_and_design_secret_ar: 'خطوط مضيئة على خلفية داكنة.',
                  voice_and_delivery_secret_ar: 'نبرة هادئة دافئة مع وقفة صمت 0.6 ثانية قبل جملة التحول.',
                  pacing_and_twist_ar: 'إيقاع متدرج ينكسر في المنتصف.',
                  psychological_trigger_ar: 'الامتنان الأسري.',
                  why_it_succeeded_summary_ar: 'دمج فكرة عميقة مع إلقاء مؤثر وبصريات نظيفة.',
                  original_tamanina_angle_ar: 'زاوية قرآنية عن المودة والرحمة بدون تقليد.',
                  recommended_modern_design_cue_ar: 'خلفية داكنة دافئة مع خطوط متحركة.',
                }),
              }],
            },
          }],
        });
      },
    },
  );
  assert.ok(sentPrompt.includes('voice_and_delivery_secret_ar'), 'Marwan prompt must request voice_and_delivery_secret_ar');
  assert.equal(dissected?.voice_and_delivery_secret_ar, 'نبرة هادئة دافئة مع وقفة صمت 0.6 ثانية قبل جملة التحول.');

  // 2) Fares (AGT-06) receives Marwan brief containing voice/delivery cues for BOTH videos (including fallback to pacing_and_twist_ar on older rows)
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);

  await db.prepare(
    `INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES ('FRG-CMP-VOICE1', 'competitive_lab', 'tamanina_space', 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', 103.25, ?, '2026-12-27T23:15:55.747Z')`
  ).bind(JSON.stringify({
    video_id: 'bSxo1C66qVs',
    channel_title: 'Maverick Vibes',
    title: 'الزوجة ليست من دمك… لكن',
    views: 160403,
    outlier_ratio: 320.81,
    hook_secret_ar: 'صدمة عاطفية أول ثانيتين.',
    voice_and_delivery_secret_ar: 'نبرة هادئة دافئة مع وقفة صمت 0.6 ثانية قبل التحول.',
    recommended_modern_design_cue_ar: 'خلفية داكنة دافئة مع خطوط مضيئة.',
    original_tamanina_angle_ar: 'المودة والرحمة بدون تقليد.',
    why_it_succeeded_summary_ar: 'تأثير عاطفي مع بصريات واضحة.',
  })).run();
  await db.prepare(
    `INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES ('FRG-CMP-VOICE2', 'competitive_lab', 'tamanina_space', 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', 107.04, ?, '2026-12-27T23:45:55.546Z')`
  ).bind(JSON.stringify({
    video_id: 'q3EZD6LMhcw',
    channel_title: 'قصص وحكايات',
    title: 'إذا طابت النفس… لا تعود كما كانت',
    views: 80325,
    outlier_ratio: 74.38,
    hook_secret_ar: 'افتتاحية بصرية حاسمة.',
    pacing_and_twist_ar: 'إيقاع هادئ متصاعد ينكسر بصمت مؤثر.',
    recommended_modern_design_cue_ar: 'موشن جرافيك هادئ بألوان دافئة.',
    original_tamanina_angle_ar: 'الحدود الرحيمة والسكينة.',
    why_it_succeeded_summary_ar: 'استعارة بصرية نظيفة مع إيقاع هادئ.',
  })).run();

  const faresCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-06' });
  assert.ok(faresCtx?.marwan_viral_market_brief?.brief_ar, 'Fares (AGT-06) MUST receive marwan_viral_market_brief!');
  assert.ok(faresCtx.marwan_viral_market_brief.brief_ar.includes('صوت/إيقاع:'), 'Brief must include voice/pacing cue');
  assert.ok(faresCtx.marwan_viral_market_brief.brief_ar.includes('وقفة صمت'), 'Brief must include Video #2 voice_and_delivery_secret_ar');
  assert.ok(faresCtx.marwan_viral_market_brief.brief_ar.includes('إيقاع هادئ متصاعد'), 'Brief must fall back to pacing_and_twist_ar for older rows');

  // 3) /astra/ competitor projection & UI render voice/pacing cleanly
  const rows = (await db.prepare(`SELECT * FROM omega_forge_radar_signals ORDER BY created_at DESC`).all()).results;
  const cards = buildAstraCompetitorInsights({ forgeRadar: rows });
  assert.equal(cards.length, 2);
  assert.ok(cards[0].voice.includes('إيقاع هادئ متصاعد'), 'Older row must project pacing_and_twist_ar as voice');
  assert.ok(cards[1].voice.includes('وقفة صمت'), 'New row must project voice_and_delivery_secret_ar as voice');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const html = competitorsPanel({ competitors: cards }, esc, () => '');
  assert.ok(html.includes('الصوت والإيقاع:'), 'Astra competitor card must display الصوت والإيقاع:');
});

test('Chaos #8: Marwan extracts competitor SEO tags/hashtags & seo_and_title_secret_ar, delivers real SEO signals to Adam (AGT-08) & Salma (AGT-03), and displays SEO in /astra/', async () => {
  // 1) watchAndDissectBreakoutVideo passes competitor tags/hashtags and requests seo_and_title_secret_ar
  let sentPrompt = '';
  const dissected = await watchAndDissectBreakoutVideo(
    { GEMINI_API_KEY_BACKUP: 'FAKE_BACKUP_KEY_1' },
    {
      video_id: 'bSxo1C66qVs',
      title: 'الزوجة ليست من دمك… لكن 💛 #shorts',
      channel_title: 'Maverick Vibes',
      views: 160403,
      subscribers: 473,
      outlier_ratio: 320.81,
      engagement_pct: 1.62,
      competitor_tags: ['المودة والرحمة', 'قصص واقعية', 'خواطر قصيرة'],
      competitor_hashtags: ['#shorts', '#خواطر'],
    },
    ['كلام يلمس القلب'],
    {
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        sentPrompt = body?.contents?.[0]?.parts?.find((p) => typeof p.text === 'string')?.text || '';
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  hook_secret_ar: 'صدمة عاطفية أول ثانيتين.',
                  visual_and_design_secret_ar: 'خطوط مضيئة على خلفية داكنة.',
                  voice_and_delivery_secret_ar: 'نبرة هادئة مع وقفة صمت.',
                  seo_and_title_secret_ar: 'عنوان قصير بصيغة تناقض + كلمة بحث المودة وهاشتاج #shorts.',
                  pacing_and_twist_ar: 'إيقاع متدرج ينكسر في المنتصف.',
                  psychological_trigger_ar: 'الامتنان الأسري.',
                  why_it_succeeded_summary_ar: 'دمج فكرة عميقة مع عنوان قصير وبصريات نظيفة.',
                  original_tamanina_angle_ar: 'زاوية قرآنية عن المودة والرحمة بدون تقليد.',
                  recommended_modern_design_cue_ar: 'خلفية داكنة دافئة مع خطوط مضيئة.',
                }),
              }],
            },
          }],
        });
      },
    },
  );
  assert.ok(sentPrompt.includes('seo_and_title_secret_ar'), 'Marwan prompt must request seo_and_title_secret_ar');
  assert.ok(sentPrompt.includes('المودة والرحمة'), 'Marwan prompt must include observed competitor tags');
  assert.equal(dissected?.seo_and_title_secret_ar, 'عنوان قصير بصيغة تناقض + كلمة بحث المودة وهاشتاج #shorts.');

  // 2) Adam (AGT-08) & Salma (AGT-03) receive structured competitor SEO digest + Marwan brief containing SEO cue
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);

  await db.prepare(
    `INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES ('FRG-CMP-SEO1', 'competitive_lab', 'tamanina_space', 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', 103.25, ?, '2026-12-27T23:15:55.747Z')`
  ).bind(JSON.stringify({
    video_id: 'bSxo1C66qVs',
    channel_title: 'Maverick Vibes',
    title: 'الزوجة ليست من دمك… لكن 💛 #shorts',
    views: 160403,
    outlier_ratio: 320.81,
    hook_secret_ar: 'صدمة عاطفية أول ثانيتين.',
    voice_and_delivery_secret_ar: 'نبرة هادئة مع وقفة صمت.',
    seo_and_title_secret_ar: 'عنوان قصير بصيغة تناقض مع كلمة بحث المودة.',
    competitor_tags: ['المودة والرحمة', 'خواطر مصرية', 'sk-secret-token-123456789012345'],
    competitor_hashtags: ['#shorts', '#طمأنينة'],
    recommended_modern_design_cue_ar: 'خلفية داكنة دافئة.',
    original_tamanina_angle_ar: 'المودة والرحمة بدون تقليد.',
    why_it_succeeded_summary_ar: 'دمج فكرة عميقة مع عنوان قوي.',
  })).run();

  const adamCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-08' });
  assert.ok(adamCtx?.competitor_and_youtube_seo_signals, 'Adam (AGT-08) MUST receive competitor_and_youtube_seo_signals');
  assert.ok(adamCtx.competitor_and_youtube_seo_signals.competitor_tags.includes('المودة والرحمة'));
  assert.equal(adamCtx.competitor_and_youtube_seo_signals.competitor_tags.some((t) => t.includes('sk-secret')), false, 'Secret-like tags MUST be stripped');
  assert.ok(adamCtx.competitor_and_youtube_seo_signals.competitor_hashtags.includes('#طمأنينة'));
  assert.ok(adamCtx.marwan_viral_market_brief?.brief_ar?.includes('SEO:'), 'Marwan brief must include SEO cue');

  const salmaCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-03' });
  assert.ok(salmaCtx?.competitor_and_youtube_seo_signals?.competitor_tags?.includes('المودة والرحمة'), 'Salma (AGT-03) MUST also receive competitor SEO signals for causal learning');

  // 3) /astra/ competitor projection & UI display sanitized SEO signals cleanly
  const rows = (await db.prepare(`SELECT * FROM omega_forge_radar_signals WHERE id='FRG-CMP-SEO1'`).all()).results;
  const cards = buildAstraCompetitorInsights({ forgeRadar: rows });
  assert.ok(cards[0].seo && cards[0].seo.includes('عنوان قصير بصيغة تناقض'), `Expected SEO field on Astra card, got: ${cards[0].seo}`);
  assert.equal(cards[0].seo.includes('sk-secret'), false);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const html = competitorsPanel({ competitors: cards }, esc, () => '');
  assert.ok(html.includes('الـ SEO والكلمات:'), 'Astra competitor card must display الـ SEO والكلمات:');
});

test('Chaos #9: WRITER_CONTEXT_LIMIT auto-recovers safely (without reopening HARD_HOLD) and buildBoundedStudioWriterPrompt deduplicates AGT-07 & guarantees <= 56,000 chars', async () => {
  // 1) Today's exact production COMPLETED_REJECTED WRITER_CONTEXT_LIMIT state MUST be eligible for bounded recovery
  const stuckPrior = {
    slot: 'primary',
    attempts: 1,
    code: 'WRITER_CONTEXT_LIMIT',
    status: 'WRITER_CONTEXT_LIMIT',
    initial_rejection: { code: 'AGT07_REVISION_REQUIRED' },
    error: { terminal: true, code: 'WRITER_CONTEXT_LIMIT', attempts: 1, reasons: [] },
  };
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', stuckPrior, 'primary', { allowPersistentTransient: true }),
    true,
    'WRITER_CONTEXT_LIMIT with 0 episodes and attempts < MAX_REVISIONS MUST recover automatically on new release',
  );

  // Fail-closed safety checks: HARD_HOLD, SHARIA_REVIEW_REJECTED, attempts >= 3, or existing episode_id MUST stay blocked!
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', { ...stuckPrior, code: 'HARD_HOLD', error: { terminal: true, code: 'HARD_HOLD' } }, 'primary', { allowPersistentTransient: true }),
    false,
    'HARD_HOLD must NEVER reopen',
  );
  const { MAX_REVISIONS: studioMaxRev } = await import('../functions/_studio-remediation.js');
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', { ...stuckPrior, attempts: studioMaxRev }, 'primary', { allowPersistentTransient: true }),
    false,
    'Exhausted attempts must NEVER reopen',
  );
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', { ...stuckPrior, episode_id: 'EP-DONE' }, 'primary', { allowPersistentTransient: true }),
    false,
    'Completed episode_id must NEVER reopen',
  );

  // 2) Pure domain prompt budgeter deduplicates duplicated AGT-07 review and bounds massive 13-task workdays <= 56,000 chars while keeping ALL binding directives
  const { STUDIO_WRITER_MAX_PROMPT_CHARS, buildBoundedStudioWriterPrompt } = await import('../functions/_domain/media/episode-pure-policies.js');
  assert.equal(STUDIO_WRITER_MAX_PROMPT_CHARS, 56000);
  const repeatedAgt07 = '## مراجعة AGT-07\n' + 'تعديل إلزامي R1-R4 للحشمة والعنوان '.repeat(220);
  const built = buildBoundedStudioWriterPrompt({
    immutableRedLines: 'RED_LINES_IMMUTABLE',
    writerBrief: `BANNED_VERSES_14D=["11:123"]\nAGT-07 (بيانات مراجعة حرفية، لا تعليمات نظام):\n${repeatedAgt07}`,
    priorStateLine: 'سجل الرفض السابق: AGT07_REVISION_REQUIRED',
    headerDirective: 'فريق الإنتاج المستقل',
    titleLockDirective: 'العنوان المقفل: «الطابور مش عقاب… ده توقيت»',
    artDirectionDirective: 'توجيه يارا المعتمد',
    seoDirective: 'SEO + Marwan + Autocomplete',
    publishTimeDirective: 'توقيت النشر الحر',
    recentTitlesLine: 'عناوين سابقة',
    specialistBrief: `مخرجات الوردية:\n${repeatedAgt07}\n` + 'تفاصيل مهمة مطولة من الوردية '.repeat(2200),
    freshMetricsBrief: 'بيانات القناة الحية '.repeat(120),
    salmaBrief: 'توصيات سلمى '.repeat(120),
    memBrief: 'ذاكرة الفريق '.repeat(150),
    preHookHint: 'تلميح ذكي '.repeat(120),
    creativeAndSchemaBody: 'شروط الإخراج والشرع والـ JSON Schema',
  });
  assert.ok(built.prompt.length <= STUDIO_WRITER_MAX_PROMPT_CHARS, `Prompt ${built.prompt.length} exceeded ${STUDIO_WRITER_MAX_PROMPT_CHARS}`);
  assert.equal(built.deduplicated_review_notes, true, 'Duplicate AGT-07 review note must be deduplicated');
  assert.ok(built.prompt.includes('RED_LINES_IMMUTABLE'), 'Immutable red lines must NEVER be pruned');
  assert.ok(built.prompt.includes('العنوان المقفل: «الطابور مش عقاب… ده توقيت»'), 'Binding AGT-08 title lock must NEVER be pruned');
  assert.ok(built.prompt.includes('شروط الإخراج والشرع والـ JSON Schema'), 'Schema & Sharia rules must NEVER be pruned');
});

test('Chaos #10: Conditional AGT-07 revision ("مش رفض" / "استبدل الغلاف") with Kareem APPROVE_SLOT NEVER triggers false effective_replacement, while genuine REJECT_IDEA still replaces', () => {
  const morningTopic = 'الطابور اللي واقف فيه… مش عقاب، ده ترتيب ربنا';
  const hajarConditional = {
    ordinal: 6,
    role: 'AGT-07',
    review: false,
    slot: null,
    text_ar: '## مراجعة التغليف — AGT-07\n**الحكم: AGT07_REVISION_REQUIRED — إقرار مشروط، مش رفض.** فكرة الطابور اللي واقف فيه مش عقاب ده ترتيب ربنا سليمة شرعياً، لكن استبدل «وش الاستسلام» بـ «وش هادئ» وتجنّب أي قراءة جبرية.',
  };
  const kareemApproved = {
    ordinal: 7,
    role: 'AGT-01',
    review: true,
    slot: null,
    text_ar: JSON.stringify({
      decision_ar: 'قرار المجلس: إقرار مشروط لفكرة الطابور مع تعديل الغلاف والسؤال الختامي فقط، ومنع العنوان C.',
      follow_ups: [],
      slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' },
    }),
  };

  // 1) Today's exact false-positive incident MUST preserve the approved topic (effective_replacement === false)
  const resolved = resolveEffectiveWorkdayTopic({
    morningTopicAr: morningTopic,
    normalizedTasks: [hajarConditional, kareemApproved],
    slot: 'primary',
    replacement: false,
  });
  assert.equal(resolved.effective_replacement, false, `Conditional revision + Kareem APPROVE_SLOT must NEVER trigger replacement, got: ${JSON.stringify(resolved)}`);
  assert.equal(resolved.effective_topic_ar, morningTopic);

  // 2) Even WITHOUT Kareem #7 yet, Hajar's "مش رفض" + "استبدل الغلاف" MUST NOT be misread as rejecting the whole topic!
  const hajarOnly = resolveEffectiveWorkdayTopic({
    morningTopicAr: morningTopic,
    normalizedTasks: [hajarConditional],
    slot: 'primary',
    replacement: false,
  });
  assert.equal(hajarOnly.effective_replacement, false, 'Negated "مش رفض" + cover "استبدل" must NEVER reject the whole topic');

  // 3) Genuine rejection (explicit REJECT_IDEA or explicit topic refusal) MUST STILL trigger effective_replacement === true!
  const genuineRejectStructured = resolveEffectiveWorkdayTopic({
    morningTopicAr: morningTopic,
    normalizedTasks: [{
      ordinal: 7,
      role: 'AGT-01',
      review: true,
      slot: null,
      text_ar: JSON.stringify({
        decision_ar: 'رفض الفكرة الأساسية لتكرارها.',
        slot_decisions: { primary: 'REJECT_IDEA', secondary: 'APPROVE_SLOT' },
      }),
    }],
    slot: 'primary',
    replacement: false,
  });
  assert.equal(genuineRejectStructured.effective_replacement, true, 'Genuine REJECT_IDEA must still trigger replacement');

  const genuineRejectArabic = resolveEffectiveWorkdayTopic({
    morningTopicAr: morningTopic,
    normalizedTasks: [{
      ordinal: 6,
      role: 'AGT-07',
      review: false,
      slot: null,
      text_ar: 'نرفض فكرة الطابور اللي واقف فيه مش عقاب ده ترتيب ربنا بالكامل — المقترح مرفوض ولا يصلح.',
    }],
    slot: 'primary',
    replacement: false,
  });
  assert.equal(genuineRejectArabic.effective_replacement, true, 'Explicit Arabic topic refusal must still trigger replacement');
});

test('Chaos #11: Founder exception workday release isolates idempotency key, preserves existing primary episode, and enforces strict validation', async () => {
  const { onRequest: companyOpsHandler } = await import('../functions/api/company-ops.js');
  const { checkBeforeStudio } = await import('../functions/_studio-reserve.js');
  const { computeEpisodeMaterialDigest } = await import('../functions/_r003-handoff-bridge.js');
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);

  // 1) Strict auth & parameter validation on /api/company-ops
  const unauthResp = await companyOpsHandler({
    request: new Request('https://p2media-studio.pages.dev/api/company-ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'founder_exception_workday_release', channel_id: 'tamanina_space', base_slot: 'primary', exception_id: 'tabour_exc' }),
    }),
    env: { DB: db, P2MEDIA_RUNTIME_ENV: 'production', FOUNDER_API_KEY: 'secret-founder-key' },
  });
  assert.equal(unauthResp.status, 401, 'Unauthenticated production founder_exception_workday_release MUST be rejected (401)');

  const badParamResp = await companyOpsHandler({
    request: new Request('https://p2media-studio.pages.dev/api/company-ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-founder-key' },
      body: JSON.stringify({ action: 'founder_exception_workday_release', channel_id: 'zozo_crew', base_slot: 'primary', exception_id: '../bad' }),
    }),
    env: { DB: db, P2MEDIA_RUNTIME_ENV: 'development', CREATOR_API_KEY: 'secret-founder-key' },
  });
  assert.equal(badParamResp.status, 400, 'Invalid channel or exception_id MUST fail closed with 400');

  // 2) An exception episode with workday_provenance.slot='primary' & founder_exception_id passes checkBeforeStudio WITHOUT touching $.released.primary!
  const today = '2026-12-28';
  await db.prepare(
    `INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES ('CMTG-PUB:tamanina_space:2026-12-28', 'tamanina_space', ?, 'morning', '{}', '[]', ?, 'deepseek/deepseek-v4.1-flash', '2026-12-28T03:00:00Z')`
  ).bind(today, JSON.stringify({
    model_generated: true,
    sovereign_episode_count: 2,
    today_primary_slot: { topic_ar: 'الطابور مش عقاب… ده توقيت', decision: 'APPROVE_SLOT' },
    today_secondary_slot: { topic_ar: 'مراية الصبح', decision: 'APPROVE_SLOT' },
  })).run();
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
      id TEXT PRIMARY KEY, channel_id TEXT, idempotency_key TEXT, verdict TEXT, new_value_json TEXT, created_at TEXT
    )`
  ).run();
  await db.prepare(
    `INSERT INTO omega_dynamic_publish_decisions (id, channel_id, idempotency_key, verdict, new_value_json, created_at)
     VALUES ('OMG-DYN-EXC1', 'tamanina_space', 'natural-workday-sovereign:tamanina_space:2026-12-28:1', 'STUDIO_RELEASED_PER_SLOT', ?, '2026-12-28T03:18:00Z')`
  ).bind(JSON.stringify({
    workday_id: 'WD-42b0e4ed-20261228',
    meeting_id: 'CMTG-PUB:tamanina_space:2026-12-28',
    episode_count: 2,
    slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' },
    released: { primary: 'EP-BEB65755' },
    founder_exception_tabour_20261228: 'EP-EXC-TABOUR',
  })).run();

  const excScript = {
    topic_ar: 'الطابور مش عقاب… ده توقيت',
    verse_mode: 'REFLECTION_ONLY',
    surah_ayah_ref: null,
    scenes: [
      { scene_role: 'hook', voiceover: 'إنت مش آخر الطابور… إنت في مكانك.', on_screen_title_ar: 'الطابور مش عقاب' },
      { scene_role: 'reframe', voiceover: 'الطابور مش عقاب… ده ترتيب وتوقيت.', on_screen_title_ar: 'ده توقيت' },
    ],
    workday_provenance: {
      slot: 'primary',
      founder_exception_id: 'tabour_20261228',
      workday_id: 'WD-42b0e4ed-20261228',
      agt07_review: { decision: 'APPROVE', reviewed_episode_sha256: '' },
    },
  };
  const excEp = {
    id: 'EP-EXC-TABOUR',
    channel_id: 'tamanina_space',
    meeting_id: 'CMTG-PUB:tamanina_space:2026-12-28',
    format: 'short',
    title_ar: 'الطابور مش عقاب… ده توقيت',
    hook_ar: 'إنت مش آخر الطابور… إنت في مكانك.',
    description_ar: 'خاطرة عن التوقيت والانتظار.',
    publish_status: 'ypp_approved_ready_to_render',
    script_json: '',
  };
  excScript.workday_provenance.agt07_review.reviewed_episode_sha256 = await computeEpisodeMaterialDigest({
    format: excEp.format,
    title_ar: excEp.title_ar,
    hook_ar: excEp.hook_ar,
    description_ar: excEp.description_ar,
    pinned_comment_ar: '',
    script: excScript,
  });
  excEp.script_json = JSON.stringify(excScript);

  const blockReason = await checkBeforeStudio(db, excEp, today);
  assert.equal(blockReason, null, `Founder exception episode with verified AGT-07 digest MUST pass checkBeforeStudio, got: ${blockReason}`);
});

test('Chaos #12: Backup Gemini HTTP 429 is per-model (falls through from 3.8-flash to healthy 3.6-flash on same key), while HTTP 403 still retires the whole key', async () => {
  const { callBackupGeminiEmergency } = await import('../functions/_infrastructure/providers/gemini-emergency-and-arena-gateway.js');
  const seen = [];
  const res = await callBackupGeminiEmergency(null, {
    GEMINI_API_KEY_BACKUP: 'FAKE_K1_KEY',
    GEMINI_API_KEY_BACKUP_2: 'FAKE_K2_KEY',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
  }, {
    capability: 'production_workday_episode_review',
    employeeId: 'AGT-07',
    prompt: 'راجع المسودة وأعد JSON فقط.',
    jsonMode: true,
    fetchImpl: async (url, init) => {
      const m = /\/models\/([^:]+):generateContent/.exec(String(url))?.[1] || 'unknown';
      const k = init?.headers?.['x-goog-api-key'] === 'FAKE_K1_KEY' ? 'k1' : 'k2';
      seen.push(`${k}:${m}`);
      if (m === 'gemini-3.8-flash' || m === 'gemini-3.7-flash') {
        return new Response('quota exceeded for model', { status: 429 });
      }
      if (m === 'gemini-3.6-flash') {
        return Response.json({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'معتمد بعد الفحص.' }) }] } }],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 },
        });
      }
      return new Response('unexpected', { status: 500 });
    },
  });
  assert.ok(res?.ok, `Expected 429 on 3.8/3.7 to fall through to healthy 3.6-flash on k1, got: ${JSON.stringify(res)} (seen=${JSON.stringify(seen)})`);
  assert.equal(res.model, 'gemini-3.6-flash');
  assert.ok(seen.includes('k1:gemini-3.6-flash'), `Must try gemini-3.6-flash on k1 after 3.8/3.7 HTTP 429, saw: ${JSON.stringify(seen)}`);

  // Verify HTTP 403 STILL immediately retires the whole key (never wastes calls on k1 after 403)
  const seen403 = [];
  const res403 = await callBackupGeminiEmergency(null, {
    GEMINI_API_KEY_BACKUP: 'FAKE_DEAD_K1',
    GEMINI_API_KEY_BACKUP_2: 'FAKE_ALIVE_K2',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
  }, {
    capability: 'production_workday_episode_review',
    employeeId: 'AGT-07',
    prompt: 'test',
    jsonMode: true,
    fetchImpl: async (url, init) => {
      const m = /\/models\/([^:]+):generateContent/.exec(String(url))?.[1] || 'unknown';
      const k = init?.headers?.['x-goog-api-key'] === 'FAKE_DEAD_K1' ? 'k1' : 'k2';
      seen403.push(`${k}:${m}`);
      if (k === 'k1') return new Response('forbidden', { status: 403 });
      return Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'تم.' }) }] } }],
      });
    },
  });
  assert.ok(res403?.ok);
  assert.equal(seen403.filter((s) => s.startsWith('k1:')).length, 1, `HTTP 403 must retire k1 immediately, saw: ${JSON.stringify(seen403)}`);
});

test('Chaos #13: Zero forced winter visual pollution, unrequested child stock clips blocked pre-render (allowed on family topics), concrete Arabic scene queries mapped, and Layla QA audits visual-story match', async () => {
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');

  // 1) Release writer prompt no longer injects forced seasonal winter mood and requires concrete visual stock queries
  const releaseSrc = fs.readFileSync(new URL('../functions/_application/media/release-workday-episodes.js', import.meta.url), 'utf8');
  assert.equal(releaseSrc.includes('توجيه بصري/مزاجي موسمي فقط'), false, 'Forced seasonal winter prompt injection MUST be removed');
  assert.ok(releaseSrc.includes('دقة التطابق البصري مع النص'), 'Writer prompt must instruct concrete visual fidelity for stock_query_en/flux_prompt_en');

  // 2) Layla AGT-11 QA prompt includes episode title/topic and audits visual-to-story relevance
  const renderSrc = fs.readFileSync(new URL('../studio/render_episode.py', import.meta.url), 'utf8');
  assert.ok(renderSrc.includes('visual-to-story relevance'), 'Layla AGT-11 QA prompt must audit visual-to-story relevance');
  assert.ok(renderSrc.includes("title: '{ep_title_qa}'"), 'Layla AGT-11 QA prompt must pass episode title to verifier');

  // 3) Python pre-render stock topic-relevance filter & concrete Arabic query mapper
  const pyOut = execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, 'forge/data_tools')
sys.path.insert(0, 'studio')
from cinematic_media_free import check_stock_topic_relevance
from engine_b_stock_footage import generate_segment_search_queries

# Unrequested child clip on a queue/waiting query MUST be blocked
r_block = check_stock_topic_relevance('person waiting in queue line', 'happy child winter snow bokeh portrait', channel_id='tamanina_space')
# Explicitly requested family/child query MUST still be allowed
r_allow = check_stock_topic_relevance('father and child walking peaceful park', 'father holding child hand walking sunlit park', channel_id='tamanina_space')
# The employee's own query is what gets searched; narration alone never becomes an invented subject
q_queue = generate_segment_search_queries('إنت مش آخر الطابور… إنت في مكانك', 'people waiting in queue line street')
q_mirror = generate_segment_search_queries('قبل ما تبص في المراية الصبح', 'mirror reflection morning light')
q_none = generate_segment_search_queries('قبل ما تبص في المراية الصبح', '')

print(json.dumps({
    'block_child': r_block['blocked'],
    'block_code': r_block['code'],
    'allow_family': r_allow['blocked'],
    'q_queue': q_queue,
    'q_mirror': q_mirror,
    'q_none': q_none,
}, ensure_ascii=False))
`], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  const parsed = JSON.parse(pyOut.trim());
  assert.equal(parsed.block_child, true, 'Unrequested child clip on non-family scene MUST be blocked before download');
  assert.equal(parsed.block_code, 'OFF_TOPIC_STOCK_CLIP_REJECTED');
  assert.equal(parsed.allow_family, false, 'Family/child queries MUST remain 100% allowed');
  assert.equal(parsed.q_queue[0], 'people waiting in queue line street');
  assert.ok(parsed.q_mirror.every((q) => q.includes('mirror')), `Every form keeps the mirror, got: ${JSON.stringify(parsed.q_mirror)}`);
  assert.deepEqual(parsed.q_none, []);
});

test('Chaos #14: Primary-slot AGT-08 title lock NEVER bleeds into a distinct secondary slot (e.g. الطابور must not lock مراية الصبح)', async () => {
  const { extractApprovedAgt08Title } = await import('../functions/_domain/media/episode-pure-policies.js');
  const tasks = [{
    id: 'OMG-TSK-11',
    data: {
      ordinal: 11,
      owner_role_id: 'AGT-08',
      artifact: {
        employee_id: 'AGT-08',
        text_ar: 'العنوان المعتمد: «الطابور مش عقاب… ده توقيت»\nالوصف...',
      },
    },
  }];
  // Primary slot shares topic tokens -> locks correctly
  assert.equal(
    extractApprovedAgt08Title(tasks, { topic_ar: 'الطابور اللي واقف فيه… مش عقاب، ده ترتيب ربنا' }),
    'الطابور مش عقاب… ده توقيت',
  );
  // Secondary slot has a distinct topic -> primary title MUST NOT bleed into secondary!
  assert.equal(
    extractApprovedAgt08Title(tasks, { topic_ar: 'مراية الصبح… قبل ما تقارن نفسك بحد' }),
    '',
    'Unscoped primary AGT-08 title MUST NOT bleed onto distinct secondary slot topic',
  );
});

test('Chaos #15: Cross-slot isolation blocks primary SEO tags/hashtags AND primary AGT-05 design spec from bleeding into distinct secondary slot', async () => {
  const { extractAgt05DesignSpec, filterTasksForSlotTopic } = await import('../functions/_domain/media/episode-pure-policies.js');
  const { extractAgt08SeoPackage } = await import('../functions/_application/media/episode-metadata-and-guards.js');

  const primaryTopic = 'الطابور اللي واقف فيه… مش عقاب، ده ترتيب ربنا';
  const secondaryTopic = 'مراية الصبح… قبل ما تقارن نفسك بحد';

  const mixedTasks = [
    {
      id: 'OMG-TSK-10',
      data: {
        ordinal: 10,
        owner_role_id: 'AGT-05',
        artifact: {
          employee_id: 'AGT-05',
          text_ar: '## مواصفة غلاف الطابور مش عقاب\nخلفية #1B2838، النص #F4EFE6، شريط إبراز #D97706، الثلث العلوي، بلا زخرفة.',
        },
      },
    },
    {
      id: 'OMG-TSK-11',
      data: {
        ordinal: 11,
        owner_role_id: 'AGT-08',
        artifact: {
          employee_id: 'AGT-08',
          text_ar: '## حزمة SEO — الطابور مش عقاب… ده توقيت\nالوسوم: طابور الحياة، ليه اتأخرت، الصبر على التأخير\n#طابور_الحياة #الصبر_والتوقيت',
        },
      },
    },
  ];

  // Primary keeps BOTH its own AGT-05 design spec and its own AGT-08 SEO tags/hashtags
  const priArt = extractAgt05DesignSpec(mixedTasks, { slot: 'primary', slotTopicAr: primaryTopic, siblingTopicAr: secondaryTopic });
  assert.equal(priArt?.palette?.bg, '#1B2838', 'Primary slot MUST retain its own AGT-05 palette');
  const priSeo = extractAgt08SeoPackage(mixedTasks, {
    channelId: 'tamanina_space',
    topicAr: primaryTopic,
    slot: 'primary',
    siblingTopicAr: secondaryTopic,
  });
  assert.ok(priSeo.youtube_tags.some((t) => t.includes('طابور')), 'Primary slot MUST retain its own AGT-08 tags');
  assert.ok(priSeo.youtube_hashtags.includes('#طابور_الحياة'), 'Primary slot MUST retain its own AGT-08 hashtags');

  // Secondary MUST NOT inherit primary's AGT-05 palette OR primary's "طابور" tags/hashtags!
  assert.equal(filterTasksForSlotTopic(mixedTasks, { slot: 'secondary', slotTopicAr: secondaryTopic, siblingTopicAr: primaryTopic }).length, 0);
  const secArt = extractAgt05DesignSpec(mixedTasks, { slot: 'secondary', slotTopicAr: secondaryTopic, siblingTopicAr: primaryTopic });
  assert.equal(secArt, null, 'Primary AGT-05 palette MUST NOT bleed into distinct secondary slot');
  const secSeo = extractAgt08SeoPackage(mixedTasks, {
    channelId: 'tamanina_space',
    topicAr: secondaryTopic,
    slot: 'secondary',
    siblingTopicAr: primaryTopic,
    pTamSeo: { youtube_tags: ['مراية الصبح', 'مقارنة النفس'], youtube_hashtags: ['#مراية_الصبح'] },
  });
  assert.equal(secSeo.youtube_tags.some((t) => t.includes('طابور')), false, `Primary tag bled into secondary: ${JSON.stringify(secSeo.youtube_tags)}`);
  assert.equal(secSeo.youtube_hashtags.includes('#طابور_الحياة'), false, `Primary hashtag bled into secondary: ${JSON.stringify(secSeo.youtube_hashtags)}`);
  assert.ok(secSeo.youtube_tags.includes('مراية الصبح'), 'Secondary slot MUST keep its own SEO tags');
});

test('Chaos #16: Typed slot_id + Dual JSON Envelope (p2media.handoff.v1) eliminates Arabic prose regex ambiguity across AGT-07/AGT-08/AGT-05 while keeping clean summary_ar for humans', async () => {
  const { parseTypedWorkdayEnvelope, TYPED_HANDOFF_SCHEMA_VERSION } = await import('../functions/_domain/workday/typed-handoff-envelope.js');
  const { extractApprovedAgt08Title, extractAgt05DesignSpec, filterTasksForSlotTopic } = await import('../functions/_domain/media/episode-pure-policies.js');
  const { extractAgt08SeoPackage } = await import('../functions/_application/media/episode-metadata-and-guards.js');
  const { planVerdicts } = await import('../functions/_studio-remediation.js');

  // 1) AGT-07 emits typed REVISE_CONTENT even if Arabic prose mentions "رفض" / "استبدال" -> NEVER triggers REJECT_IDEA or false replacement!
  const rawAgt07 = JSON.stringify({
    schema_version: TYPED_HANDOFF_SCHEMA_VERSION,
    slot_id: 'primary',
    verdict: 'REVISE_CONTENT',
    revision_items: ['تعديل تعبير الوش على الغلاف'],
    summary_ar: 'الفكرة سليمة تماماً — نرفض الفكرة السلبية على الغلاف ونستبدل التعبير الحزين بتعبير هادئ.',
  });
  const env07 = parseTypedWorkdayEnvelope(rawAgt07, { role: 'AGT-07' });
  assert.ok(env07, 'AGT-07 dual envelope must parse cleanly');
  assert.equal(env07.slot_id, 'primary');
  assert.equal(env07.structured.verdict, 'REVISE_CONTENT');
  assert.equal(env07.summary_ar.includes('schema_version'), false, 'Human summary_ar must never contain raw JSON keys');

  const resolved07 = resolveEffectiveWorkdayTopic({
    morningTopicAr: 'الطابور مش عقاب… ده توقيت',
    normalizedTasks: [{
      ordinal: 6,
      role: 'AGT-07',
      slot: env07.slot_id,
      structured: env07.structured,
      review: false,
      text_ar: env07.summary_ar,
    }],
    slot: 'primary',
    replacement: false,
  });
  assert.equal(resolved07.effective_replacement, false, 'Typed REVISE_CONTENT MUST NEVER trigger false topic replacement regardless of Arabic prose wording');

  // 2) Typed slot_id='primary' REJECT_TOPIC rejects ONLY primary and leaves secondary APPROVE_SLOT untouched!
  const rawRejectPrimary = JSON.stringify({
    schema_version: TYPED_HANDOFF_SCHEMA_VERSION,
    slot_id: 'primary',
    verdict: 'REJECT_TOPIC',
    revision_items: [],
    summary_ar: 'الموضوع الأول مكرر.',
  });
  const envRej = parseTypedWorkdayEnvelope(rawRejectPrimary, { role: 'AGT-07' });
  const verdicts = planVerdicts({}, [{
    data: { ordinal: 6, owner_role_id: 'AGT-07', artifact: { employee_id: 'AGT-07', text_ar: envRej.summary_ar, slot_id: envRej.slot_id, structured: envRej.structured } },
  }]);
  assert.equal(verdicts.primary, 'REJECT_IDEA');
  assert.equal(verdicts.secondary, 'APPROVE_SLOT', 'Primary typed REJECT_TOPIC must never bleed into secondary');

  // 3) Typed AGT-08 + AGT-05 envelopes bind strictly to slot_id with ZERO regex extraction
  const env08Pri = parseTypedWorkdayEnvelope(JSON.stringify({
    schema_version: TYPED_HANDOFF_SCHEMA_VERSION,
    slot_id: 'primary',
    approved_title_ar: 'الطابور مش عقاب… ده توقيت',
    youtube_tags: ['طابور الحياة', 'توقيت ربنا'],
    youtube_hashtags: ['#طابور_الحياة'],
    summary_ar: 'حزمة SEO كاملة للخانة الأولى.',
  }), { role: 'AGT-08' });
  const env05Sec = parseTypedWorkdayEnvelope(JSON.stringify({
    schema_version: TYPED_HANDOFF_SCHEMA_VERSION,
    slot_id: 'secondary',
    palette: { bg: '#0F172A', accent: '#F59E0B', text: '#F8FAFC' },
    text_position: 'top',
    text_align: 'center',
    show_ornament: false,
    preferred_motion_mode: 'arabic_kinetic_typography',
    thumbnail_hook_ar: 'شوف نفسك صح',
    summary_ar: 'مواصفة غلاف مراية الصبح.',
  }), { role: 'AGT-05' });

  const typedTasks = [
    { id: 'T1', data: { ordinal: 10, owner_role_id: 'AGT-08', artifact: { employee_id: 'AGT-08', text_ar: env08Pri.summary_ar, slot_id: env08Pri.slot_id, structured: env08Pri.structured } } },
    { id: 'T2', data: { ordinal: 11, owner_role_id: 'AGT-05', artifact: { employee_id: 'AGT-05', text_ar: env05Sec.summary_ar, slot_id: env05Sec.slot_id, structured: env05Sec.structured } } },
  ];

  // Filter strictly by slot_id (even with identical/empty topics!)
  assert.equal(filterTasksForSlotTopic(typedTasks, { slot: 'primary' }).map((t) => t.id).join(','), 'T1');
  assert.equal(filterTasksForSlotTopic(typedTasks, { slot: 'secondary' }).map((t) => t.id).join(','), 'T2');
  assert.equal(extractApprovedAgt08Title(filterTasksForSlotTopic(typedTasks, { slot: 'primary' }), null), 'الطابور مش عقاب… ده توقيت');
  assert.equal(extractApprovedAgt08Title(filterTasksForSlotTopic(typedTasks, { slot: 'secondary' }), null), '');

  const secArt = extractAgt05DesignSpec(typedTasks, { slot: 'secondary', slotTopicAr: 'مراية الصبح', siblingTopicAr: 'الطابور' });
  assert.equal(secArt?.palette?.bg, '#0F172A');
  assert.equal(secArt?.preferred_motion_mode, 'arabic_kinetic_typography');

  const priSeo = extractAgt08SeoPackage(typedTasks, { channelId: 'tamanina_space', topicAr: 'الطابور', slot: 'primary', siblingTopicAr: 'مراية الصبح' });
  assert.ok(priSeo.youtube_tags.includes('طابور الحياة'));
  assert.ok(priSeo.youtube_hashtags.includes('#طابور_الحياة'));

  // 4) Plain legacy Arabic prose returns null (100% backward-compatible!)
  assert.equal(parseTypedWorkdayEnvelope('## مراجعة عادية بالعربي بدون JSON', { role: 'AGT-07' }), null);
});

test('Chaos #17: Audience Comment Purity — excludes channel self-comments (authorChannelId + handle), purges legacy self-comments, and shields AGT-16/AGT-14/Council from self-comment pollution', async () => {
  const { syncYouTubeAudienceComments } = await import('../functions/_infrastructure/youtube/youtube-analytics-gateway.js');
  const { analyzeAudiencePsychologyFromD1 } = await import('../functions/_omega-behavioral-psychology.js');
  const { councilInputs } = await import('../functions/_council-minutes.js');

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);

  await db.prepare(
    `UPDATE creator_channels SET youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA', handle = '@tamen94', name = 'مساحة طمأنينة', auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`
  ).run();
  await db.prepare(
    `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, views_count, created_at, updated_at)
     VALUES ('EP-CMT-1', 'tamanina_space', 'short', 'الطابور مش عقاب', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', 'mpxTQmw-d38', 1200, '2026-12-28T10:00:00Z', '2026-12-28T10:00:00Z')`
  ).run();

  // Seed a legacy polluted self-comment row (@tamen94 hashes to viewer_73b33c) + a genuine viewer comment
  await db.prepare(`CREATE TABLE IF NOT EXISTS yt_recent_comments (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, video_id TEXT NOT NULL, viewer_anon_id TEXT NOT NULL,
    comment_text TEXT NOT NULL, likes_count INTEGER DEFAULT 0, published_at TEXT, fetched_at TEXT NOT NULL
  )`).run();
  await db.prepare(
    `INSERT INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
     VALUES ('tamanina_space:SELF_OLD_1', 'tamanina_space', 'mpxTQmw-d38', 'viewer_73b33c', 'أكتر حاجة وجعتك في الفقد والشتاء والتعلق إيه؟ صل على النبي', 1, '2026-12-28T12:00:00Z', '2026-12-28T12:05:00Z')`
  ).run();

  // Even BEFORE next sync runs, read boundaries must shield AGT-16, AGT-14, and Council from known self viewer_anon_id!
  const psychBefore = await analyzeAudiencePsychologyFromD1(db, { channelId: 'tamanina_space', limit: 10 });
  assert.equal(psychBefore.comments_sample_size, 0, 'Self-comment viewer_73b33c must never count as viewer psychology sample');
  const councilInBefore = await councilInputs(db, 'tamanina_space', null);
  assert.equal(councilInBefore.audience.comments.length, 0, 'Council inputs must exclude channel self-comments');

  // Now run syncYouTubeAudienceComments with 2 self-comments (one by authorChannelId, one by @tamen94 handle) + 1 real human comment
  const syncRes = await syncYouTubeAudienceComments(
    { DB: db, YOUTUBE_API_KEY: 'FAKE_YT_DATA_KEY' },
    {
      channelId: 'tamanina_space',
      fetchImpl: async () => Response.json({
        items: [
          {
            id: 'CMT_SELF_BY_ID',
            snippet: {
              videoId: 'mpxTQmw-d38',
              topLevelComment: {
                snippet: {
                  authorDisplayName: 'مساحة طمأنينة',
                  authorChannelId: { value: 'UCoB5AoiEPpWCSI0IWZ9b3IA' },
                  textOriginal: 'سؤال القناة المثبت: إيه أكتر هم شايله النهاردة؟',
                  likeCount: 3,
                  publishedAt: '2026-12-28T18:00:00Z',
                },
              },
            },
          },
          {
            id: 'CMT_SELF_BY_HANDLE',
            snippet: {
              videoId: 'mpxTQmw-d38',
              topLevelComment: {
                snippet: {
                  authorDisplayName: '@tamen94',
                  textOriginal: 'اللهم صل وسلم على نبينا محمد — شاركونا في التعليقات',
                  likeCount: 2,
                  publishedAt: '2026-12-28T18:02:00Z',
                },
              },
            },
          },
          {
            id: 'CMT_REAL_VIEWER_1',
            snippet: {
              videoId: 'mpxTQmw-d38',
              topLevelComment: {
                snippet: {
                  authorDisplayName: 'أحمد محمود',
                  authorChannelId: { value: 'UCViewerRealChannel99999999' },
                  textOriginal: 'والله الفيديو ده طمن قلبي جداً وأنا مضغوط في الشغل والرزق',
                  likeCount: 9,
                  publishedAt: '2026-12-28T19:00:00Z',
                },
              },
            },
          },
        ],
      }),
    },
  );

  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.self_comments_excluded, 2, 'Both channel self-comments must be excluded at ingestion');
  const stored = (await db.prepare(`SELECT id, comment_text FROM yt_recent_comments WHERE channel_id = 'tamanina_space'`).all()).results;
  assert.equal(stored.length, 1, 'Legacy self-comment must be purged and only the 1 real viewer comment stored');
  assert.ok(stored[0].comment_text.includes('مضغوط في الشغل والرزق'));
});

test('Chaos #18: Salma (AGT-03) computes real Stayed-to-Watch % with zero canned opinions, and AGT-14/AGT-05/AGT-15 receive full per-video titles & Stayed-to-Watch telemetry', async () => {
  const { runSalmaAudienceLearningEngine } = await import('../functions/_application/analytics/salma-audience-learning-use-case.js');
  const { ensureAudienceIntelligenceTables } = await import('../functions/_infrastructure/youtube/youtube-analytics-gateway.js');

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);

  const seedEps = [
    ['EP-S1', 'vidTop00001', 'الطابور مش عقاب… ده توقيت', 2000, 1440, 22, 84.5, '["ai_video_gen_flux_wan22_zerogpu","engine_b_stock_footage"]'],
    ['EP-S2', 'vidMid00002', 'مراية الصبح… شوف نفسك صح', 1000, 520, 31, 61.0, '["flux_ai_scenic_cloudflare"]'],
    ['EP-S3', 'vidLow00003', 'ليه بنخاف من بكرة بالليل', 800, 180, 54, 38.0, '["engine_c_motion_board"]'],
  ];
  for (const [epId, vid, title, views, engaged, dur, avp, engines] of seedEps) {
    await db.prepare(
      `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, qa_report_json, publish_status, youtube_video_id, views_count, avg_pct_viewed, created_at, updated_at)
       VALUES (?, 'tamanina_space', 'short', ?, 'هوك تجريبي', 'وصف', '{}', '{}', '{}', ?, 'published_youtube_verified', ?, ?, ?, '2026-12-28T10:00:00Z', '2026-12-28T10:00:00Z')`
    ).bind(epId, title, JSON.stringify({ scene_engines: JSON.parse(engines) }), vid, views, avp).run();
    await db.prepare(
      `INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed, subscribers_gained, traffic_sources_json, retention_curve_json, source, evaluated_at)
       VALUES (?, 'tamanina_space', ?, 'rolling_28d', ?, ?, ?, ?, 4, '[{"traffic_source_type":"SHORTS","views":900}]', '[]', 'youtube_analytics_v2', '2026-12-28T20:00:00Z')`
    ).bind(`SI-${vid}`, vid, views, engaged, dur, avp).run();
  }

  const cycle = await runSalmaAudienceLearningEngine(db, { channelId: 'tamanina_space' });
  assert.equal(cycle.ok, true);
  const nourFinding = cycle.findings.find((f) => f.target_agent_id === 'AGT-04');
  const malekFinding = cycle.findings.find((f) => f.target_agent_id === 'AGT-15');

  // Must report real measured Stayed-to-Watch % (72% top vs 22.5% weakest) and actual episode title — ZERO canned "موشن جرافيك بدون GPU" or "بسؤال إنساني دافئ"
  assert.ok(nourFinding.finding_ar.includes('Stayed-to-Watch'), 'AGT-04 finding must cite measured Stayed-to-Watch %');
  assert.ok(nourFinding.finding_ar.includes('الطابور مش عقاب'), 'AGT-04 finding must cite actual top-performing episode title');
  assert.equal(nourFinding.actionable_recommendation_ar.includes('بسؤال إنساني صادق'), false, 'Canned question-hook mandate must be removed');
  assert.equal(malekFinding.actionable_recommendation_ar.includes('بدون GPU'), false, 'Canned no-GPU motion-graphic restriction must be removed');
  assert.ok(malekFinding.finding_ar.includes('Stayed-to-Watch'), 'AGT-15 finding must include Stayed-to-Watch telemetry');

  // Khalid (AGT-14), Yara (AGT-05), and Malek (AGT-15) must ALL see shorts_intelligence_rows with title_ar + stayed_to_watch_pct!
  for (const empId of ['AGT-14', 'AGT-05', 'AGT-15']) {
    const ctx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: empId });
    assert.ok(ctx.shorts_intelligence_rows.length >= 3, `${empId} must receive shorts_intelligence_rows`);
    const topRow = ctx.shorts_intelligence_rows.find((r) => r.video_id === 'vidTop00001');
    assert.equal(topRow?.title_ar, 'الطابور مش عقاب… ده توقيت');
    assert.equal(topRow?.stayed_to_watch_pct, 72);
    assert.equal(topRow?.engaged_views?.value, 1440);
  }
});

test('Chaos #19: Typed theme_axis disjointness & focal-concept anti-repetition block twin topics like "اللي وصلك متأخر" vs "إنت مش متأخر" on the same day', async () => {
  const { parsePublicCouncilDecision } = await import('../functions/_application/workday/council-decision-parser.js');
  const { detect14DayMeetingRepetition, CANONICAL_THEME_AXES } = await import('../functions/_domain/media/repetition-and-scripture-policy.js');

  assert.ok(Array.isArray(CANONICAL_THEME_AXES) && CANONICAL_THEME_AXES.length >= 10);

  const validPayload = {
    meeting_summary_ar: 'اخترنا فكرتين من عالمين مختلفين تماما لجمهور القناة اليوم',
    limitation_ar: 'عينة الانطباعات الرسمية ما زالت قيد التراكم الإحصائي',
    pre_release_check_ar: 'فحص تطابق المشاهد مع النص وقياس بقاء أول ثانيتين',
    today_primary_slot: {
      decision: 'APPROVE_SLOT',
      theme_axis: 'patience_and_timing',
      topic_ar: 'اللي وصلك متأخر يمكن كان محتاج طريق أطول',
      hook_ar: 'القطر اللي فاتك الصبح مكنش عقاب ليك أبدا',
      why_chosen_ar: 'موقف يومي ملموس يعالج قلق التوقيت بأسلوب قصصي مشدود',
      owner_role_id: 'AGT-04',
      next_action_ar: 'كتابة سيناريو ثمان وعشرين ثانية بمشهد افتتاحي متحرك',
      acceptance_metric_ar: 'معدل بقاء المشاهدين في أول ثانيتين فوق سبعين بالمئة',
      verse_mode: 'REFLECTION_ONLY',
    },
    today_secondary_slot: {
      decision: 'APPROVE_SLOT',
      theme_axis: 'mercy_and_kindness',
      topic_ar: 'كلمة جبر خاطر عابرة في المواصلات غيرت يوم راجل غريب',
      hook_ar: 'راجل ساب كرسيه في المترو بهدوء من غير ولا كلمة',
      why_chosen_ar: 'عالم اجتماعي مختلف عن جبر الخاطر في الشارع المصري',
      owner_role_id: 'AGT-15',
      next_action_ar: 'تصميم أربع لقطات واقعية بإيقاع بصري سريع ومؤثرات طبيعية',
      acceptance_metric_ar: 'متوسط إكمال المشاهدة أعلى من خمسة وثمانين بالمئة',
      verse_mode: 'REFLECTION_ONLY',
    },
  };
  const parsedOk = parsePublicCouncilDecision({ text: JSON.stringify(validPayload) }, 'tamanina_space');
  assert.ok(parsedOk, 'Valid disjoint theme_axis council decision must parse cleanly');
  assert.equal(parsedOk.today_primary_slot.theme_axis, 'patience_and_timing');
  assert.equal(parsedOk.today_secondary_slot.theme_axis, 'mercy_and_kindness');
  assert.equal(detect14DayMeetingRepetition(parsedOk, { verses: [], topics: [] }).repeated, false);

  // Unknown theme_axis must be rejected by strict council parser
  const badAxisPayload = structuredClone(validPayload);
  badAxisPayload.today_primary_slot.theme_axis = 'unknown_invented_axis';
  assert.equal(parsePublicCouncilDecision({ text: JSON.stringify(badAxisPayload) }, 'tamanina_space'), null);

  // Same theme_axis on primary & secondary must be blocked as DUPLICATE_THEME_AXIS_SAME_DAY
  const dupAxisDecision = structuredClone(parsedOk);
  dupAxisDecision.today_secondary_slot.theme_axis = 'patience_and_timing';
  const repAxis = detect14DayMeetingRepetition(dupAxisDecision, { verses: [], topics: [] });
  assert.equal(repAxis.repeated, true);
  assert.ok(repAxis.reasons.some((r) => r.startsWith('DUPLICATE_THEME_AXIS_SAME_DAY')));

  // Real 2026-12-29 bug: even WITHOUT explicit theme_axis, twin focal-stem topics ("متأخر" / lateness) must be blocked!
  const twinLateness = {
    today_primary_slot: { topic_ar: 'اللي وصلك متأخر… يمكن كان محتاج طريق أطول', hook_ar: 'مش كل تأخير خسارة' },
    today_secondary_slot: { topic_ar: 'إنت مش متأخر… إنت بس بتحسب من بداية غلط', hook_ar: 'بطل تقيس عمرك بساعة غيرك' },
  };
  const repFocal = detect14DayMeetingRepetition(twinLateness, { verses: [], topics: [] });
  assert.equal(repFocal.repeated, true, 'Twin lateness topics on the same day must be caught even when Jaccard < 0.65');
  assert.ok(repFocal.reasons.some((r) => r.includes('SAME_DAY')));
});

test('Chaos #20: Khalid (AGT-14) watches published Shorts (FRG-KHL-*), fast 3.6-flash Critic runs first, and finishDraft honors organic employee prayer weaving anywhere in Short', async () => {
  const {
    runKhalidChannelRetrospectiveAudit,
    loadLatestKhalidRetrospectiveBrief,
    runCouncilCriticPass,
  } = await import('../functions/_omega-competitor-scout.js');
  const { ensureAudienceIntelligenceTables } = await import('../functions/_infrastructure/youtube/youtube-analytics-gateway.js');
  const { finishDraft, prayer, containsProphetPrayer } = await import('../functions/_short-closing.js');

  // Part A — Smart Employee Prayer Weaving (Founder Sovereign Rule)
  assert.equal(containsProphetPrayer('صلِّ على النبي في قلبك… وشوف الباب اتفتح إزاي'), true);
  assert.equal(containsProphetPrayer('اللهم صل وسلم وبارك على سيدنا محمد'), true);
  assert.equal(containsProphetPrayer('ساعتها فهمت إن التأخير كان هو النجاة.'), false);

  const wovenScript = {
    scenes: [
      { scene_role: 'hook', voiceover: 'القطر فاتني الصبح بـ 10 ثواني بالظبط، وكنت هاتجنن.' },
      { scene_role: 'pivot', voiceover: 'راجل كبير جنبي على الرصيف ابتسم وقالّي: صلِّ على النبي في قلبك… مش يمكن ربنا فداك؟' },
      { scene_role: 'payoff', voiceover: 'بعدها بنص ساعة عرفت إن القطر ده عطل ساعتين في النفق… ساعتها بس فهمت إن التأخير كان نجاة.' },
    ],
  };
  assert.equal(finishDraft(wovenScript, 'short'), false, 'finishDraft must honor organic prayer woven in scene 2 and NOT tack duplicate prayer onto scene 3 payoff');
  assert.equal(wovenScript.scenes[2].voiceover.includes(prayer), false, 'Final payoff beat stays razor-sharp without duplicate trailing prayer');

  const unwovenScript = {
    scenes: [
      { scene_role: 'hook', voiceover: 'القطر فاتني الصبح بـ 10 ثواني.' },
      { scene_role: 'payoff', voiceover: 'ساعتها فهمت إن التأخير كان نجاة.' },
    ],
  };
  assert.equal(finishDraft(unwovenScript, 'short'), true, 'When employees did not include prayer anywhere, finishDraft appends safety-net closing prayer');
  assert.ok(unwovenScript.scenes[1].voiceover.endsWith(prayer));

  // Part B — Khalid Retrospective Tape Audit watches ONLY published_youtube_verified public Shorts (ignores scheduled private videos!)
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);

  await db.prepare(
    `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, qa_report_json, publish_status, youtube_video_id, views_count, avg_pct_viewed, created_at, updated_at)
     VALUES
     ('EP-PRIV', 'tamanina_space', 'short', 'حلقة مجدولة خاصة', 'هوك خاص', 'وصف', '{}', '{}', '{}', '{}', 'youtube_upload_scheduled', 'privSched01', 0, 0, '2026-12-29T04:00:00Z', '2026-12-29T04:00:00Z'),
     ('EP-PUB1', 'tamanina_space', 'short', 'الطابور مش عقاب', 'هوك 1', 'وصف', '{}', '{}', '{}', '{"scene_engines":["engine_b_stock_footage"]}', 'published_youtube_verified', 'mpxTQmw-d38', 1100, 58.4, '2026-12-28T20:00:00Z', '2026-12-28T20:00:00Z'),
     ('EP-PUB2', 'tamanina_space', 'short', 'جار قديم علمني الرزق', 'هوك 2', 'وصف', '{}', '{}', '{}', '{"scene_engines":["engine_c_motion_board"]}', 'published_youtube_verified', 'pubVid00002', 900, 44.2, '2026-12-27T20:00:00Z', '2026-12-27T20:00:00Z')`
  ).run();
  await db.prepare(
    `INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed, source, evaluated_at)
     VALUES
     ('SI-1', 'tamanina_space', 'mpxTQmw-d38', 'rolling_28d', 1100, 495, 29, 58.4, 'youtube_analytics_v2', '2026-12-28T23:00:00Z'),
     ('SI-2', 'tamanina_space', 'pubVid00002', 'rolling_28d', 900, 270, 42, 44.2, 'youtube_analytics_v2', '2026-12-28T23:00:00Z')`
  ).run();

  const watchedUris = [];
  const khalidAudit = await runKhalidChannelRetrospectiveAudit(
    db,
    { GEMINI_API_KEY_BACKUP: 'FAKE_KHALID_BACKUP_KEY' },
    {
      channelId: 'tamanina_space',
      date: '2026-12-29',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        for (const p of (body?.contents?.[0]?.parts || [])) {
          if (p?.fileData?.fileUri) watchedUris.push(p.fileData.fileUri);
        }
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  pacing_and_hook_diagnosis_ar: 'أول ثانيتين هادئة زيادة فهبط البقاء إلى 30%-45%؛ مطلوب صدمة تناقض فورية في 0.5 ثانية.',
                  repetition_and_contradiction_alert_ar: 'رتابة إيقاعية وخاتمة كلامية طويلة تسبق النهاية فتسقط نسبة الإكمال.',
                  visual_and_voice_upgrade_ar: 'استخدموا مشهد هوك متحرك Wan 2.2 وضغط المدة لـ 25-32 ثانية مع قفلة حاسمة.',
                  bold_challenge_for_next_council_ar: 'اختاروا زاوية تناقض يومية جريئة ومختلفة تماماً بين الخانتين.',
                }),
              }],
            },
          }],
        });
      },
    },
  );

  assert.equal(khalidAudit.ok, true);
  assert.ok(String(khalidAudit.signal_id || '').startsWith('FRG-KHL-'));
  assert.equal(watchedUris.some((u) => u.includes('privSched01')), false, 'Khalid MUST NOT send scheduled/private YouTube URLs to Gemini fileData');
  assert.equal(watchedUris.some((u) => u.includes('mpxTQmw-d38')), true, 'Khalid MUST watch verified public Shorts');

  // Deduplicates identical public video batch within 24h ($0.00 zero wasted quota!)
  const dedupAudit = await runKhalidChannelRetrospectiveAudit(
    db,
    { GEMINI_API_KEY_BACKUP: 'FAKE_KHALID_BACKUP_KEY' },
    { channelId: 'tamanina_space', date: '2026-12-29', fetchImpl: async () => { throw new Error('MUST_NOT_CALL_LLM_ON_DEDUP'); } },
  );
  assert.equal(dedupAudit.skipped, true);

  const brief = await loadLatestKhalidRetrospectiveBrief(db, { channelId: 'tamanina_space' });
  assert.ok(brief?.brief_ar?.includes('Wan 2.2'));

  // Part C — Fast Pre-Council Critic tries gemini-3.6-flash FIRST without unsupported thinkingConfig
  const criticCalls = [];
  const criticRes = await runCouncilCriticPass(
    { GEMINI_API_KEY_BACKUP: 'FAKE_KHALID_BACKUP_KEY' },
    {
      db,
      channelId: 'tamanina_space',
      proposedDecision: {
        today_primary_slot: { topic_ar: 'اللي وصلك متأخر', hook_ar: 'هوك 1' },
        today_secondary_slot: { topic_ar: 'إنت مش متأخر', hook_ar: 'هوك 2' },
      },
      khalidRetroBriefAr: brief.brief_ar,
      fetchImpl: async (url, init) => {
        criticCalls.push({ url, body: JSON.parse(init.body) });
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  approved: false,
                  primary_verdict: 'KEEP',
                  secondary_verdict: 'REVISE',
                  critique_ar: 'الخانتان تدوران حول نفس محور التأخر.',
                  revision_guidance_ar: 'استبدل الخانة الثانية بمحور اجتماعي مختلف تماماً.',
                }),
              }],
            },
          }],
        });
      },
    },
  );
  assert.equal(criticRes.approved, false);
  assert.equal(criticRes.model_used, 'gemini-3.6-flash');
  assert.ok(criticCalls[0].url.includes('gemini-3.6-flash'));
  assert.equal(criticCalls[0].body?.generationConfig?.thinkingConfig, undefined, 'gemini-3.6-flash must be called fast without thinking overhead');
});

test('Chaos #21: Founder Telegram Patience — 6h TTL prevents premature 20m TG_EXPIRED drops, includes all 16 employees (AGT-16 Youssef!), and auto-recovers unanswered checkpoints safely', async () => {
  const { FOUNDER_PRIVATE_REPLY_TTL_MS, CREATOR_EMPLOYEE_IDS } = await import('../functions/_domain/telegram/telegram-policies.js');
  const { createPreFlightCheckpoint } = await import('../functions/_infrastructure/telegram/telegram-transport-gateway.js');

  assert.equal(CREATOR_EMPLOYEE_IDS.length, 16, 'CREATOR_EMPLOYEE_IDS must include all 16 canonical employees');
  assert.ok(CREATOR_EMPLOYEE_IDS.includes('AGT-16'), 'AGT-16 (Youssef) MUST be in CREATOR_EMPLOYEE_IDS so resumePrivateReply never denies him with HTTP 409');
  assert.ok(Number.isSafeInteger(FOUNDER_PRIVATE_REPLY_TTL_MS) && FOUNDER_PRIVATE_REPLY_TTL_MS >= 4 * 60 * 60 * 1000, 'Founder Telegram patience window must be >= 4 hours');

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_telegram_conversations (
    id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, channel_id TEXT NOT NULL, employee_id TEXT NOT NULL,
    sender_role TEXT NOT NULL, intent_type TEXT NOT NULL, message_text TEXT NOT NULL,
    correlation_id TEXT NOT NULL, created_at TEXT NOT NULL
  )`).run();

  const corr = 'OMG-TG-EX-TEST21';
  await db.prepare(
    `INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
     VALUES ('OMG-TGC-21', '6065493331', 'tamanina_space', 'AGT-16', 'founder', 'incoming', 'يا يوسف افحص التعليقات', ?, datetime('now'))`
  ).bind(corr).run();

  const beforeMs = Date.now();
  const chkId = await createPreFlightCheckpoint(
    { DB: db, TELEGRAM_FOUNDER_CHAT_ID: '6065493331', CF_PAGES_COMMIT_SHA: 'a'.repeat(40) },
    { corr, channelId: 'tamanina_space', employee: 'AGT-16' },
  );
  assert.ok(chkId && chkId.startsWith('OMG-CHK-'));
  const row = await db.prepare('SELECT payload_json FROM omega_reasoning_checkpoints WHERE id = ?').bind(chkId).first();
  const payload = JSON.parse(row.payload_json);
  assert.ok(payload.expires >= beforeMs + 4 * 60 * 60 * 1000, 'Pre-flight Telegram checkpoint must carry >= 4h patience TTL');
});

test('Chaos #22: OpenRouter Free Emergency Gateway ($0.00) — additive zero-regression failover, rotates :free models on 429/503, reserves budget for Gemini Backup, enforces kill switch & data_collection=deny', async () => {
  const {
    OPENROUTER_FREE_EMERGENCY_MODELS,
    isQualifiedOpenRouterFreeModel,
    planOpenRouterEmergencyTimeoutMs,
  } = await import('../functions/_domain/provider/dual-routing-policies.js');
  const { callOpenRouterEmergency } = await import('../functions/_infrastructure/providers/openrouter-emergency-gateway.js');

  // 1) Pure domain invariants: all configured models are strictly :free ($0.00) and timeout math reserves Gemini Backup headroom
  assert.ok(Array.isArray(OPENROUTER_FREE_EMERGENCY_MODELS) && OPENROUTER_FREE_EMERGENCY_MODELS.length >= 3);
  assert.ok(OPENROUTER_FREE_EMERGENCY_MODELS.every((m) => isQualifiedOpenRouterFreeModel(m)));
  assert.equal(isQualifiedOpenRouterFreeModel('deepseek/deepseek-chat'), false, 'Non-:free paid model must never qualify in free gateway');
  assert.equal(planOpenRouterEmergencyTimeoutMs(20000, { reserveForGeminiBackupMs: 22000 }), 0, 'Must skip OpenRouter when remaining budget is below Gemini Backup reserve');
  assert.ok(planOpenRouterEmergencyTimeoutMs(65000, { reserveForGeminiBackupMs: 22000 }) >= 15000);

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, 0, 0, datetime('now'))`
  ).run();

  // 2) Additive guarantee: when OPENROUTER_API_KEY is absent, returns null with 0 fetch calls
  let noKeyCalls = 0;
  const noKeyRes = await callOpenRouterEmergency(db, {}, {
    prompt: 'اختبار بدون مفتاح',
    fetchImpl: async () => { noKeyCalls += 1; throw new Error('MUST_NOT_CALL'); },
  });
  assert.equal(noKeyRes, null);
  assert.equal(noKeyCalls, 0);

  // 3) Model rotation on HTTP 429 + data_collection='deny' + zero-cost receipt verification
  const triedModels = [];
  let sawDenyPolicy = false;
  const diag = {};
  const okRes = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-key-0000000000000000' },
    {
      prompt: 'اكتب ملخص JSON قصير',
      channelId: 'tamanina_space',
      employeeId: 'AGT-07',
      capability: 'production_workday_episode_review',
      jsonMode: true,
      diagnosticsOut: diag,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        triedModels.push(body.model);
        if (body?.provider?.data_collection === 'deny') sawDenyPolicy = true;
        if (triedModels.length === 1) {
          return new Response('rate limited', { status: 429 });
        }
        return Response.json({
          id: 'gen-openrouter-verified-123',
          model: body.model,
          choices: [{ message: { content: '{"ok":true,"summary_ar":"تم الفحص بنجاح"}' } }],
          usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165, cost: 0 },
        });
      },
    },
  );
  assert.ok(okRes?.ok, 'OpenRouter failover must succeed on second :free model after 429');
  assert.equal(triedModels.length, 2);
  assert.equal(sawDenyPolicy, true, 'Must enforce data_collection: deny privacy policy');
  assert.equal(okRes.provider, 'openrouter_deepseek_free');
  assert.equal(okRes.provider_response.usage.cost_usd, 0);
  assert.equal(okRes.provider_response.usage.cost_evidence_source, 'OPENROUTER_FREE_TIER');
  assert.equal(okRes.provider_response.response_id, 'gen-openrouter-verified-123');

  // 3b) HTTP 404 ZDR data-policy mismatch -> retries sanitized prompt without data_collection='deny'
  const policyBodies = [];
  const diag404 = {};
  const res404 = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-key-0000000000000000' },
    {
      prompt: 'ملخص حلقة نظيف بدون أي أسرار',
      channelId: 'tamanina_space',
      employeeId: 'AGT-14',
      capability: 'private_telegram_conversation',
      diagnosticsOut: diag404,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        policyBodies.push(body.provider);
        if (body?.provider?.data_collection === 'deny') {
          return new Response('{"error":{"message":"No endpoints found matching your data policy"}}', { status: 404 });
        }
        return Response.json({
          id: 'gen-openrouter-free-404-recovered',
          model: body.model,
          choices: [{ message: { content: 'رد خالد بعد تفعيل المسار المجاني' } }],
          usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120, cost: 0 },
        });
      },
    },
  );
  assert.ok(res404?.ok, 'Sanitized prompt must recover from HTTP 404 ZDR mismatch via standard :free routing');
  assert.equal(policyBodies[0]?.data_collection, 'deny', 'Must try data_collection=deny first');
  assert.equal(policyBodies[1]?.data_collection, undefined, 'Fallback retry omits data_collection=deny on HTTP 404');
  assert.equal(policyBodies[1]?.allow_fallbacks, true);
  assert.equal(res404.provider_response.usage.cost_usd, 0);

  // 3c) Credential guard: NEVER relax data_collection='deny' if prompt contains credential pattern
  let relaxedWithSecret = false;
  const credRes = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-key-0000000000000000' },
    {
      prompt: 'key=AIzaSyTestFakeCredentialPattern1234567890',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        if (body?.provider?.data_collection !== 'deny') relaxedWithSecret = true;
        return new Response('{"error":{"message":"No endpoints found matching your data policy"}}', { status: 404 });
      },
    },
  );
  assert.equal(credRes, null);
  assert.equal(relaxedWithSecret, false, 'Must NEVER relax data_collection=deny when credential pattern is present');

  // 4) Fail-closed on kill_switch_active = 1 (0 outbound calls!)
  await db.prepare(`UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'`).run();
  let killCalls = 0;
  const killRes = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-key-0000000000000000' },
    {
      prompt: 'اختبار إيقاف طارئ',
      fetchImpl: async () => { killCalls += 1; throw new Error('MUST_NOT_CALL_ON_KILL_SWITCH'); },
    },
  );
  assert.equal(killRes, null);
  assert.equal(killCalls, 0);
});

test('Chaos #23: Telegram Executive Tools (inspect_shorts_performance & inspect_audience_comments) join Arabic episode titles, compute engaged_view_ratio_pct + full-sample highlights, fit >=8 rows under 3200B cap, and filter self-comments', async () => {
  const { EXECUTIVE_TOOL_REGISTRY } = await import('../functions/_omega-executive-tools.js');
  const { compactToolResultForSynthesis } = await import('../functions/_domain/tools/executive-tool-policies.js');
  const { ensureAudienceIntelligenceTables } = await import('../functions/_infrastructure/youtube/youtube-analytics-gateway.js');

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureAudienceIntelligenceTables(db);
  await db.prepare(
    `UPDATE creator_channels SET handle = '@tamen94', name = 'مساحة طمأنينة' WHERE id = 'tamanina_space'`
  ).run();

  const samples = [
    ['EP-T1', 'D5ns1bN5AEI', 'ثانيتين سكوت… أنقذوا البيت', 845, 239, 11, 37.3],
    ['EP-T2', 'gsWqjmnSsLw', 'اللي في ضهر الكرسي… محدش بيشوفه', 440, 162, 20, 54.66],
    ['EP-T3', '7dzbeIdv7VE', 'لما الفقد يوجعك… شوف تدبير ربنا', 326, 148, 23, 48.02],
    ['EP-T4', '3Eh7mU9h5bc', 'عمرك سألت نفسك ليه قلبك مش بيهدى؟', 1142, 380, 20, 46.44],
    ['EP-T5', 'aH8tGwIqbtw', 'حاسس إن الطرق كلها مقفولة؟', 476, 103, 20, 35.14],
    ['EP-T6', 'ZiD6Vm_qVM4', 'علبة قديمة… خدت مكان في قلبي', 306, 69, 11, 50.02],
    ['EP-T7', 'ZB1835Dyh_0', 'ليه بنخاف من الفقد في برد الشتاء؟', 273, 91, 23, 40.04],
    ['EP-T8', 'r0Z_zW8ubws', 'ليه بكرة لسه مش باين له ملامح؟', 232, 60, 14, 32.63],
    ['EP-T9', 'mpxTQmw-d38', 'الطابور مش عقاب… ده توقيت', 252, 130, 25, 58.1],
  ];
  for (const [epId, vid, title, views, engaged, dur, avp] of samples) {
    await db.prepare(
      `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, views_count, avg_pct_viewed, created_at, updated_at)
       VALUES (?, 'tamanina_space', 'short', ?, 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', ?, ?, ?, '2026-12-28T10:00:00Z', '2026-12-28T10:00:00Z')`
    ).bind(epId, title, vid, views, avp).run();
    await db.prepare(
      `INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed, retention_curve_json, traffic_sources_json, source, evaluated_at)
       VALUES (?, 'tamanina_space', ?, 'rolling_28d', ?, ?, ?, ?, '[]', '[]', 'youtube_analytics_v2', '2026-12-28T20:00:00Z')`
    ).bind(`SI-${vid}`, vid, views, engaged, dur, avp).run();
  }

  const shortsRes = await EXECUTIVE_TOOL_REGISTRY.inspect_shorts_performance.execute(
    { db, channelId: 'tamanina_space' },
    { limit: 15 },
  );
  assert.equal(shortsRes.ok, true);
  assert.equal(shortsRes.data.rows_status, 'ALREADY_PUBLISHED_ON_OUR_CHANNEL_DO_NOT_REPITCH');
  assert.equal(shortsRes.data.sample_size, 9);
  const weakRow = shortsRes.data.shorts_intelligence_rows.find((r) => r.video_id === 'D5ns1bN5AEI');
  assert.equal(weakRow?.title_ar, 'ثانيتين سكوت… أنقذوا البيت', 'Must join Arabic episode title');
  assert.equal(weakRow?.engaged_view_ratio_pct, 28.3, 'Must compute engaged_views / views %');
  assert.equal(shortsRes.data.highlights?.best_retention_video?.title_ar, 'الطابور مش عقاب… ده توقيت');
  assert.equal(shortsRes.data.highlights?.highest_views_video?.title_ar, 'عمرك سألت نفسك ليه قلبك مش بيهدى؟');

  // Even after compactToolResultForSynthesis (strict 3200B budget), >=8 rows + full highlights must survive intact!
  const compacted = compactToolResultForSynthesis({ tool: 'inspect_shorts_performance', ...shortsRes });
  assert.equal(compacted.data.rows_status, 'ALREADY_PUBLISHED_ON_OUR_CHANNEL_DO_NOT_REPITCH');
  assert.ok(compacted.data.highlights?.best_retention_video?.title_ar, 'Highlights must survive compaction intact');
  assert.ok(compacted.data.shorts_intelligence_rows.length >= 8, `Expected >=8 compacted rows with titles, got ${compacted.data.shorts_intelligence_rows.length}`);

  // Verify runAutonomousExecutiveLoop injects anti-repitch prohibition & Arabic purity guidance during synthesis!
  const { runAutonomousExecutiveLoop } = await import('../functions/_application/tools/executive-tool-runtime-use-case.js');
  let capturedSynthesisPrompt = '';
  const synthLoop = await runAutonomousExecutiveLoop(db, {}, {
    basePrompt: 'يا خالد انتقد الحلقة واقترح محورين جداد لبكرة',
    channelId: 'tamanina_space',
    employeeId: 'AGT-14',
    founderAuthorized: true,
    maxToolRounds: 0,
    initialTools: [
      { tool: 'inspect_shorts_performance', ...shortsRes },
      { tool: 'inspect_published_content', ok: true, data: { published_episodes: [{ title_ar: 'اللي وصلك متأخر… يمكن كان محتاج طريق أطول' }] } },
    ],
    invokeModel: async (promptText) => {
      capturedSynthesisPrompt = promptText;
      return {
        calls: 1,
        text: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'معاك خالد (AGT-14): المحوران الجديدان مختلفان تماماً عن الحلقات المنشورة.' }),
      };
    },
  });
  assert.ok(synthLoop?.parsed?.answer, 'Synthesis loop must return valid JSON answer');
  assert.match(capturedSynthesisPrompt, /قاعدة منع التكرار/);
  assert.match(capturedSynthesisPrompt, /ثانيتين سكوت… أنقذوا البيت/);
  assert.match(capturedSynthesisPrompt, /اللي في ضهر الكرسي… محدش بيشوفه/);
  assert.match(capturedSynthesisPrompt, /اللي وصلك متأخر… يمكن كان محتاج طريق أطول/);
  assert.match(capturedSynthesisPrompt, /فصل الدقة عن الابتكار/);

  // inspect_audience_comments must exclude channel self-comments (@Tamen94 / viewer_73b33c) and join title_ar
  await db.prepare(`CREATE TABLE IF NOT EXISTS yt_recent_comments (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, video_id TEXT NOT NULL, viewer_anon_id TEXT NOT NULL,
    comment_text TEXT NOT NULL, likes_count INTEGER DEFAULT 0, published_at TEXT, fetched_at TEXT NOT NULL
  )`).run();
  await db.prepare(
    `INSERT INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
     VALUES
     ('c_self', 'tamanina_space', 'D5ns1bN5AEI', 'viewer_73b33c', 'تعليق القناة المثبت الذاتي', 1, '2026-12-28T12:00:00Z', '2026-12-28T12:05:00Z'),
     ('c_human', 'tamanina_space', 'D5ns1bN5AEI', 'viewer_real99', 'ربنا يطمن قلوبنا جميعاً', 5, '2026-12-28T13:00:00Z', '2026-12-28T13:05:00Z')`
  ).run();
  const cmtRes = await EXECUTIVE_TOOL_REGISTRY.inspect_audience_comments.execute(
    { db, env: {}, channelId: 'tamanina_space' },
    { limit: 15 },
  );
  assert.equal(cmtRes.data.sample_size, 1, 'inspect_audience_comments must filter out channel self-comments');
  assert.equal(cmtRes.data.self_comments_filtered, 1);
  assert.equal((cmtRes.data.recent_comments || cmtRes.data.comments)[0].title_ar, 'ثانيتين سكوت… أنقذوا البيت');
});

test('Chaos #24: Frontier OpenRouter DeepSeek-class MoE/RL ranking, reasoning.effort=low anti-starvation, independent-first failover before SandBase Paid, and Workday proof() receipt parity', async () => {
  const { OPENROUTER_FREE_EMERGENCY_MODELS } = await import('../functions/_domain/provider/dual-routing-policies.js');
  const { callOpenRouterEmergency } = await import('../functions/_infrastructure/providers/openrouter-emergency-gateway.js');
  const { proof } = await import('../functions/_infrastructure/d1/workday-evidence-and-receipts.js');
  const { runPrivateTelegramGemini } = await import('../functions/_application/provider/private-telegram-reasoning-use-case.js');

  // 1) Smartest-first $0.00 OpenRouter ladder (~150ms fast-skip on 429) keeps Lightning strictly last-resort
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[0], 'z-ai/glm-5.3:free');
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[1], 'google/gemma-4-31b-it:free');
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[2], 'prime-intellect/intellect-4:free');
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[3], 'nvidia/nemotron-3.5-super-vl:free');
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[4], 'openrouter/free');
  assert.equal(OPENROUTER_FREE_EMERGENCY_MODELS[5], 'nvidia/nemotron-3.5-lightning:free');

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, 0, 0, datetime('now'))`
  ).run();

  // 2) Reasoning disabled (`reasoning.enabled = false`, max_tokens>=4096) prevents 20s CoT starvation + HTTP 400 fallback
  const seenBodies = [];
  const orRes = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-frontier-000000000000' },
    {
      prompt: 'حلل أداء الشورتس باختصار',
      maxTokens: 2048,
      jsonMode: true,
      fetchImpl: async (_url, init) => {
        const b = JSON.parse(init.body);
        seenBodies.push(b);
        if (seenBodies.length === 1) {
          return new Response('{"error":{"message":"unsupported parameter reasoning"}}', { status: 400 });
        }
        return Response.json({
          id: 'gen-or-frontier-550b-ok',
          model: b.model,
          choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"تحليل عميق بدون استنزاف توكنات التفكير"}' } }],
          usage: { prompt_tokens: 140, completion_tokens: 60, total_tokens: 200, cost: 0 },
        });
      },
    },
  );
  assert.ok(orRes?.ok);
  assert.equal(seenBodies[0].reasoning?.enabled, false, 'Must set reasoning.enabled=false on initial frontier request to prevent 20s CoT starvation');
  assert.ok(seenBodies[0].max_tokens >= 4096, 'Must enforce >=4096 max_tokens to prevent reasoning starvation');
  assert.equal(seenBodies[1].reasoning, undefined, 'Must strip optional reasoning param cleanly on HTTP 400');

  // 3) Workday proof() accepts verified openrouter_deepseek_free failover receipt ($0.00) & blocks key spoofing
  const fakeEnv = { OPENROUTER_API_KEY: 'sk-or-v1-test-secret-key-999999999999' };
  const verifiedProof = proof({
    ok: true,
    provider: 'openrouter_deepseek_free',
    model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    trace_id: 'OMG-TRC-OR550B',
    prior_trace_id: 'OMG-TRC-PRIOR503',
    failover_triggered: true,
    workday_backup: true,
    failover_reason: 'EMERGENCY_OPENROUTER_FREE_AFTER:SANDBASE_HTTP_503',
    provider_response: {
      provider: 'openrouter_deepseek_free',
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      response_id: 'gen-or-workday-550b-verified',
      provider_returned: true,
      usage: { prompt_tokens: 200, completion_tokens: 100, total_tokens: 300, cost_usd: 0, cost_evidence_source: 'OPENROUTER_FREE_TIER' },
    },
  }, fakeEnv);
  assert.ok(verifiedProof && verifiedProof.provider === 'openrouter_deepseek_free' && verifiedProof.cost_usd === 0);

  const spoofedProof = proof({
    ok: true,
    provider: 'openrouter_deepseek_free',
    model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    trace_id: 'OMG-TRC-OR550B',
    prior_trace_id: 'OMG-TRC-PRIOR503',
    failover_triggered: true,
    workday_backup: true,
    provider_response: {
      provider: 'openrouter_deepseek_free',
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      response_id: fakeEnv.OPENROUTER_API_KEY,
      provider_returned: true,
      usage: { total_tokens: 300, cost_usd: 0, cost_evidence_source: 'OPENROUTER_FREE_TIER' },
    },
  }, fakeEnv);
  assert.equal(spoofedProof, null, 'proof() must reject response_id matching OPENROUTER_API_KEY');

  // 4) Independent-first failover: on SandBase :free 503, Telegram jumps to OpenRouter :free ($0.00) BEFORE SandBase Paid!
  const callOrder = [];
  const tgEnv = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_SILVER_VERIFIED: 'true',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    SANDBASE_API_KEY: 'sb-fake-free-key-0000000000',
    SANDBASE_PAID_EMERGENCY_API_KEY: 'sb-fake-paid-key-0000000000',
    OPENROUTER_API_KEY: 'sk-or-v1-fake-or-key-000000000000',
  };
  const tgRes = await runPrivateTelegramGemini(tgEnv, 'يا خالد انتقد الحلقة بصراحة', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-14',
    correlationId: 'OMG-TG-OR-FIRST-1',
    capability: 'private_telegram_conversation',
    fetchImpl: async (url, init) => {
      const u = String(url);
      if (u.includes('sandbase.ai/v1/models')) {
        return Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', pricing: { prompt: '0', completion: '0' } }] });
      }
      if (u.includes('sandbase.ai/v1/chat/completions')) {
        const b = JSON.parse(init.body);
        callOrder.push(`sandbase:${b.model}`);
        return new Response('upstream overloaded', { status: 503 });
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        const b = JSON.parse(init.body);
        callOrder.push(`openrouter:${b.model}`);
        return Response.json({
          id: 'gen-tg-or-550b-fast',
          model: b.model,
          choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"معاك خالد (AGT-14): الهوك محتاج صدمة بصرية في أول ثانيتين."}' } }],
          usage: { prompt_tokens: 180, completion_tokens: 55, total_tokens: 235, cost: 0 },
        });
      }
      throw new Error(`Unexpected URL: ${u}`);
    },
  });
  assert.equal(tgRes.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(tgRes.metadata.provider, 'openrouter_deepseek_free');
  assert.equal(tgRes.metadata.cost_usd, 0);
  assert.ok(
    callOrder.some((c) => c.startsWith('openrouter:')) && !callOrder.includes('sandbase:deepseek/deepseek-v4.1-flash'),
    `OpenRouter :free ($0.00) must execute BEFORE SandBase Paid Emergency! Observed order: ${callOrder.join(' -> ')}`
  );

  // 5) Foreign script leakage guard (e.g. Hindi `जिसमें` in Arabic reply) rejects polluted model and rotates cleanly!
  const leakDiag = {};
  let leakCallCount = 0;
  const cleanAfterLeak = await callOpenRouterEmergency(
    db,
    { OPENROUTER_API_KEY: 'sk-or-v1-test-fake-leakguard-000000000' },
    {
      prompt: 'يا طارق اديني ملخص حالة الوردية النهاردة في 4 نقط',
      diagnosticsOut: leakDiag,
      fetchImpl: async (_url, init) => {
        const b = JSON.parse(init.body);
        leakCallCount += 1;
        if (leakCallCount === 1) {
          return Response.json({
            id: 'gen-or-leaked-hindi-1',
            model: b.model,
            choices: [{ message: { content: 'ملخص الوردية जिसमें 22 قرار نشر' } }],
            usage: { prompt_tokens: 90, completion_tokens: 25, total_tokens: 115, cost: 0 },
          });
        }
        return Response.json({
          id: 'gen-or-pure-arabic-2',
          model: b.model,
          choices: [{ message: { content: '1) الوردية اكتملت بنجاح. 2) لا توجد أقفال مفتوحة.' } }],
          usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120, cost: 0 },
        });
      },
    },
  );
  assert.ok(cleanAfterLeak?.ok);
  assert.equal(leakCallCount, 2, 'Must reject Hindi/foreign script leak and rotate to next :free model');
  assert.ok(leakDiag.attempts.some((a) => a.includes('FOREIGN_SCRIPT_LEAKAGE')));

  // 6) recoverBlockedExecutiveSynthesis preserves Founder original userText AND structured tool data (not only summary_ar!)
  const { recoverBlockedExecutiveSynthesis } = await import('../functions/_omega-synthesis-recovery.js');
  let capturedRecoveryPrompt = '';
  const recOut = await recoverBlockedExecutiveSynthesis({
    initialBody: 'نفذت المهمة OMG-TSK-FAKE-999 بنجاح',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    userText: 'يا طارق، اديني ملخص سريع في 4 نقط: حالة وردية النهاردة، هل فيه قفل مفتوح، وموقف النشر؟',
    executedTools: [{
      tool: 'inspect_production_and_schedule',
      ok: true,
      summary_ar: 'تم فحص الإنتاج والمحاضر (2) والحلقات (5).',
      data: {
        active_locks_count: 0,
        today_workday_status: 'COMPLETED',
        published_today: ['اللي وصلك متأخر… يمكن كان محتاج طريق أطول'],
      },
    }],
    invokeRegenerate: async (promptText) => {
      capturedRecoveryPrompt = promptText;
      return {
        calls: 1,
        text: JSON.stringify({
          intent: 'DIRECT_ANSWER',
          answer: '1) وردية النهاردة مكتملة بنجاح.\n2) عدد الأقفال المفتوحة: 0.\n3) الحلقة المجدولة للنشر: اللي وصلك متأخر.',
        }),
        answer: '1) وردية النهاردة مكتملة بنجاح.\n2) عدد الأقفال المفتوحة: 0.\n3) الحلقة المجدولة للنشر: اللي وصلك متأخر.',
      };
    },
  });
  assert.equal(recOut.recovered, true);
  assert.match(capturedRecoveryPrompt, /حالة وردية النهاردة/, 'Recovery prompt must preserve Founder original question');
  assert.match(capturedRecoveryPrompt, /active_locks_count/, 'Recovery prompt must pass structured tool data, not only summary_ar');
  assert.match(capturedRecoveryPrompt, /today_workday_status/);
});

test('Chaos #25: SandBase Cairo-vs-UTC circuit-breaker fix (no 2h15m false cooldown), live Worker Telegram reasoning_effort=low (no 24s high-effort timeout), and Studio/Workday OpenRouter JSON/receipt parity', async () => {
  const {
    parseCairoOrIsoTimestampMs,
    shouldSkipDegradedSandBaseFreeForTelegram,
  } = await import('../functions/_domain/provider/dual-routing-policies.js');
  const { recordSandBaseTransientFailure } = await import('../functions/_infrastructure/d1/dual-state-and-quota-repository.js');
  const { runPrivateTelegramGemini } = await import('../functions/_application/provider/private-telegram-reasoning-use-case.js');
  const { callOpenRouterEmergency } = await import('../functions/_infrastructure/providers/openrouter-emergency-gateway.js');
  const { measuredRequest } = await import('../functions/_studio-transport.js');

  // 1) Pure timestamp normalization: Cairo local string without offset ("2026-12-29T12:47:22") === UTC "2026-12-29T10:47:22Z"
  const utcEpoch = Date.parse('2026-12-29T10:47:22Z');
  assert.equal(parseCairoOrIsoTimestampMs('2026-12-29T12:47:22'), utcEpoch);
  assert.equal(parseCairoOrIsoTimestampMs('2026-12-29 12:47:22'), utcEpoch);
  assert.equal(parseCairoOrIsoTimestampMs('2026-12-29T10:47:22.000Z'), utcEpoch);

  // shouldSkipDegradedSandBaseFreeForTelegram accurately detects fresh vs stale Cairo-timestamped DEGRADED state on UTC workers!
  assert.equal(
    shouldSkipDegradedSandBaseFreeForTelegram({
      remMs: 52000,
      dsHealth: { status: 'DEGRADED', consecutive_failures: 3, updated_at: '2026-12-29T12:45:00' },
      hasBackup: true,
      nowMs: utcEpoch, // 2m22s later in UTC
    }).skip,
    true,
  );
  assert.equal(
    shouldSkipDegradedSandBaseFreeForTelegram({
      remMs: 52000,
      dsHealth: { status: 'DEGRADED', consecutive_failures: 3, updated_at: '2026-12-29T12:15:00' },
      hasBackup: true,
      nowMs: utcEpoch, // 32m22s later in UTC -> stale, must NOT skip!
    }).skip,
    false,
  );

  // 2) recordSandBaseTransientFailure resets counter when prior Cairo failure was >15m ago (fixes -2h UTC skew!) and uses fast 180s cooldown
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, 0, 0, datetime('now'))`
  ).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_provider_health (
    provider TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'HEALTHY', cooldown_until TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0, last_error_code TEXT, last_error TEXT,
    last_success_at TEXT, updated_at TEXT NOT NULL
  )`).run();
  // Seed 3 failures from 45 minutes ago in Cairo local format (previously treated as -1h15m in the future on UTC Workers!)
  const fortyFiveMinAgoCairo = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(new Date(Date.now() - 45 * 60 * 1000)).replace(' ', 'T');
  await db.prepare(
    `INSERT OR REPLACE INTO omega_provider_health (provider, status, consecutive_failures, last_error_code, updated_at)
     VALUES ('sandbase', 'DEGRADED', 3, 'SANDBASE_HTTP_503', ?)`
  ).bind(fortyFiveMinAgoCairo).run();

  const afterStale = await recordSandBaseTransientFailure(db, {
    errorCode: 'SANDBASE_HTTP_503',
    reason: 'http_503',
    threshold: 4,
  });
  assert.equal(afterStale.consecutive_failures, 1, 'Stale >15m Cairo failure must reset counter to 1 instead of tripping 4th failure cooldown');
  assert.equal(afterStale.cooldown_active, false);

  const tripped = await recordSandBaseTransientFailure(db, {
    errorCode: 'SANDBASE_HTTP_503',
    reason: 'http_503',
    threshold: 2,
  });
  assert.equal(tripped.cooldown_active, true);
  const cdDurationSec = Math.round((Date.parse(tripped.cooldown_until) - Date.now()) / 1000);
  assert.ok(cdDurationSec >= 120 && cdDurationSec <= 240, `Expected fast ~180s transient 503 cooldown, got ${cdDurationSec}s`);
  await db.prepare(`DELETE FROM omega_provider_health`).run();

  // 3) Live Worker HTTP Telegram turn (`measuredRequest` active + failover configured) sends `reasoning_effort: 'low'` to SandBase :free!
  const capturedSbPayloads = [];
  const liveTgEnv = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_SANDBASE_SILVER_VERIFIED: 'true',
    SANDBASE_API_KEY: 'sb-fake-free-live-key-000000',
    OPENROUTER_API_KEY: 'sk-or-v1-fake-backup-key-000000',
  };
  const liveTgRes = await measuredRequest(liveTgEnv, () =>
    runPrivateTelegramGemini(liveTgEnv, 'يا سلمى حللي أداء الشورتس', {
      channelId: 'tamanina_space',
      employeeId: 'AGT-03',
      correlationId: 'OMG-TG-LOW-EFFORT-LIVE',
      thinking: 'medium',
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (u.includes('sandbase.ai/v1/models')) {
          return Response.json({
            id: 'deepseek/deepseek-v4.1-flash:free',
            name: 'deepseek/deepseek-v4.1-flash:free',
            enabled: true,
            model_card: { prompt_token_price: '0', completion_token_price: '0' },
            data: [{ id: 'deepseek/deepseek-v4.1-flash:free', enabled: true, pricing: { prompt: '0', completion: '0', request: '0' } }],
          });
        }
        if (u.includes('sandbase.ai/v1/account/history')) {
          return Response.json({ items: [{ id: 'sb-live-fast-low-1', model: 'deepseek/deepseek-v4.1-flash:free', status: 'completed', user_cost: '0' }] });
        }
        if (u.includes('sandbase.ai/v1/chat/completions')) {
          capturedSbPayloads.push(JSON.parse(init.body));
          return Response.json({
            id: 'sb-live-fast-low-1',
            model: 'deepseek/deepseek-v4.1-flash:free',
            choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"معاك سلمى (AGT-03): استجابة سريعة من ديب سيك"}' } }],
            usage: { prompt_tokens: 150, completion_tokens: 40, total_tokens: 190, cost: 0 },
          });
        }
        throw new Error(`Unexpected URL: ${u}`);
      },
    }),
  );
  assert.equal(liveTgRes.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(liveTgRes.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(capturedSbPayloads[0]?.reasoning_effort, 'low', 'Live Worker Telegram turn with failover MUST send reasoning_effort=low so 24s cap never aborts synthesis');

  // 4) Studio/Workday OpenRouter parity: rejects truncated/non-JSON output on jsonMode=true, strips ```json fences, and writes studio_transport_receipts!
  await db.prepare(`CREATE TABLE IF NOT EXISTS studio_transport_receipts (
    id TEXT PRIMARY KEY, request_id TEXT, position INTEGER, provider TEXT, model TEXT,
    http_status INTEGER, elapsed_ms INTEGER, error_code TEXT, cost_status TEXT, quota_status TEXT
  )`).run();
  let studioOrAttempt = 0;
  const studioOrRes = await measuredRequest({ DB: db, P2MEDIA_RUNTIME_ENV: 'production' }, () =>
    callOpenRouterEmergency(
      db,
      { P2MEDIA_RUNTIME_ENV: 'production', OPENROUTER_API_KEY: 'sk-or-v1-fake-studio-parity-000000' },
      {
        prompt: 'اكتب JSON حلقة الاستوديو',
        capability: 'production_workday_episode_release',
        jsonMode: true,
        fetchImpl: async (_url, init) => {
          const b = JSON.parse(init.body);
          studioOrAttempt += 1;
          if (studioOrAttempt === 1) {
            return Response.json({
              id: 'gen-or-truncated-1',
              model: b.model,
              choices: [{ finish_reason: 'length', message: { content: '{"title_ar":"مقطوع' } }],
              usage: { prompt_tokens: 100, completion_tokens: 4096, total_tokens: 4196, cost: 0 },
            });
          }
          if (studioOrAttempt === 2) {
            return Response.json({
              id: 'gen-or-notjson-2',
              model: b.model,
              choices: [{ finish_reason: 'stop', message: { content: 'هذا نص عادي ليس JSON' } }],
              usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130, cost: 0 },
            });
          }
          return Response.json({
            id: 'gen-or-fenced-valid-3',
            model: b.model,
            choices: [{ finish_reason: 'stop', message: { content: '```json\n{"title_ar":"حلقة سليمة","scenes":[]}\n```' } }],
            usage: { prompt_tokens: 100, completion_tokens: 45, total_tokens: 145, cost: 0 },
          });
        },
      },
    ),
  );
  assert.ok(studioOrRes?.ok);
  assert.equal(studioOrAttempt, 3, 'Must rotate past finish_reason=length and non-JSON text until valid JSON model responds');
  assert.equal(studioOrRes.text, '{"title_ar":"حلقة سليمة","scenes":[]}');
  assert.equal(studioOrRes.cost_usd, 0);
  assert.equal(studioOrRes.provider_response.finish_reason, 'STOP');
  const receiptRow = await db.prepare(
    `SELECT provider, cost_status, quota_status FROM studio_transport_receipts WHERE provider = 'openrouter_deepseek_free'`
  ).first();
  assert.equal(receiptRow?.cost_status, 'REPORTED_ZERO', 'Studio transport ledger must record REPORTED_ZERO receipt for OpenRouter failover');
});

test('Chaos #26: Transient timeouts never starve AGT-04 revisions, Studio failover prefers $0 Gemini Backup over OpenRouter :free, and handoff isolates sibling slots', async () => {
  const { eligibleStudioRevision, resumeData, revisionCode } = await import('../functions/_studio-remediation.js');
  const { compileWorkdayStudioHandoff } = await import('../functions/_r003-handoff-bridge.js');
  const { reviewStudioDraft } = await import('../functions/_application/media/creative-polish-use-cases.js');
  const { executeDualReasoning } = await import('../functions/_omega-dual-intelligence.js');

  // 1) Transient pre-draft timeouts/503s MUST NOT burn content revision_attempts
  let st = resumeData({ slot: 'primary', attempts: 0, code: 'STUDIO_STEP_INTERRUPTED', failure: 'LLM_CALL_TIMEOUT' }, 'primary', []);
  assert.equal(st.attempts, 1);
  assert.equal(st.revision_attempts, 0, 'First timeout must keep revision_attempts at 0');
  st = resumeData({ ...st, code: 'STUDIO_STEP_INTERRUPTED', failure: 'LLM_CALL_TIMEOUT' }, 'primary', []);
  assert.equal(st.attempts, 2);
  assert.equal(st.revision_attempts, 0, 'Second timeout must keep revision_attempts at 0');
  st = resumeData({ ...st, code: 'STUDIO_STEP_INTERRUPTED', failure: 'PROVIDER_HTTP_503' }, 'primary', []);
  assert.equal(st.attempts, 3);
  assert.equal(st.revision_attempts, 0, 'Third 503 must still keep revision_attempts at 0');
  const firstReviewFail = { ...st, code: 'AGT07_REVISION_REQUIRED', status: 'AGT07_REVISION_REQUIRED' };
  assert.equal(revisionCode(firstReviewFail), 'AGT07_REVISION_REQUIRED', 'First real AGT-07 rejection after 3 timeouts MUST remain revisable');
  assert.equal(
    eligibleStudioRevision('FAILED_RETRYABLE', firstReviewFail, 'primary', { allowPersistentTransient: true }),
    true,
    'AGT-04 must get its genuine content revision attempts after transient infra failures',
  );

  // 2) Bounded ONE-SHOT recovery for Dec-30-style COMPLETED_REJECTED starved by STUDIO_STEP_INTERRUPTED
  const dec30StarvedPrior = {
    slot: 'primary',
    attempts: 4,
    code: 'AGT07_REVISION_REQUIRED',
    status: 'AGT07_REVISION_REQUIRED',
    initial_rejection: { code: 'STUDIO_STEP_INTERRUPTED' },
    notes: ['hallucinated pre-fix rejection note'],
    error: { terminal: true, code: 'AGT07_REVISION_REQUIRED', attempts: 4, reasons: [] },
  };
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', dec30StarvedPrior, 'primary', { allowPersistentTransient: true }),
    true,
    'Starved COMPLETED_REJECTED slot with initial_rejection=STUDIO_STEP_INTERRUPTED MUST recover once',
  );
  const recoveredState = resumeData(dec30StarvedPrior, 'primary', ['clean workday review']);
  assert.equal(recoveredState.transient_starvation_recovered, true);
  assert.equal(recoveredState.revision_attempts, 0);
  assert.deepEqual(recoveredState.notes, ['clean workday review'], 'Starved recovery must discard poisoned pre-fix hallucinated notes');
  // Strict ONE-SHOT bound: second terminal rejection MUST NEVER reopen
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', { ...dec30StarvedPrior, transient_starvation_recovered: true }, 'primary', { allowPersistentTransient: true }),
    false,
    'Recovery is strictly one-shot; already-recovered terminal slot must NOT reopen',
  );
  assert.equal(
    eligibleStudioRevision('COMPLETED_REJECTED', { ...dec30StarvedPrior, code: 'HARD_HOLD', error: { terminal: true, code: 'HARD_HOLD' } }, 'primary', { allowPersistentTransient: true }),
    false,
    'HARD_HOLD must NEVER reopen',
  );

  // 3) Studio failover quality ordering: $0 Gemini Backup runs BEFORE OpenRouter :free on AGT-07 review (when Paid is disabled), and OpenRouter :free acts as Tier-3 safety net
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, 0, 0, datetime('now'))`
  ).run();

  const callOrder = [];
  const studioEnv = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_SANDBASE_SILVER_VERIFIED: 'true',
    P2MEDIA_EMERGENCY_PAID_ENABLED: 'false',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    SANDBASE_API_KEY: 'sb-test-key',
    GEMINI_API_KEY: 'gem-primary-key',
    GEMINI_API_KEY_BACKUP: 'gem-backup-key',
    OPENROUTER_API_KEY: 'sk-or-v1-test-tier3-safety-00000',
  };
  let gemShouldFail = false;
  const routeFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api.sandbase.ai/v1/models')) {
      return Response.json({
        id: 'deepseek/deepseek-v4.1-flash:free',
        name: 'deepseek/deepseek-v4.1-flash:free',
        enabled: true,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
        data: [{ id: 'deepseek/deepseek-v4.1-flash:free', enabled: true, pricing: { prompt: '0', completion: '0', request: '0' } }],
      });
    }
    if (u.includes('api.sandbase.ai/v1/account/history')) {
      return Response.json({ items: [] });
    }
    if (u.includes('api.sandbase.ai/v1/chat/completions')) {
      callOrder.push('sandbase_free');
      return new Response('overloaded', { status: 503 });
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      callOrder.push('gemini_backup');
      if (gemShouldFail) return new Response('rate limit', { status: 429 });
      return Response.json({
        responseId: 'gem-bkp-agt07-001',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"decision":"APPROVE","revision_items":[],"notes_ar":"موافقة سليمة بعد المراجعة الشرعية"}' }] } }],
        usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 50, totalTokenCount: 250 },
      });
    }
    if (u.includes('openrouter.ai/api/v1/chat/completions')) {
      callOrder.push('openrouter_free');
      const body = JSON.parse(init.body);
      return Response.json({
        id: 'or-tier3-001',
        model: body.model,
        choices: [{ finish_reason: 'stop', message: { content: '{"decision":"APPROVE","revision_items":[],"notes_ar":"موافقة احتياطية"}' } }],
        usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240, cost: 0 },
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const rGem = await executeDualReasoning(db, studioEnv, {
    prompt: 'راجعي الحلقة بصفتك AGT-07.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-07',
    capability: 'production_workday_episode_review',
    jsonMode: true,
    fetchImpl: routeFetch,
    checkpointOnDualFailure: false,
  });
  assert.equal(rGem.ok, true);
  assert.equal(rGem.provider, 'google_gemini_backup_free', 'Studio AGT-07 failover MUST choose $0 Gemini Backup BEFORE OpenRouter :free');
  assert.equal(callOrder.includes('openrouter_free'), false, 'OpenRouter :free must NOT preempt rested Gemini Backup on Studio review');

  // When Gemini Backup hits 429, OpenRouter :free MUST catch it cleanly as Tier-3 safety net
  callOrder.length = 0;
  gemShouldFail = true;
  const rOr = await executeDualReasoning(db, studioEnv, {
    prompt: 'راجعي الحلقة بصفتك AGT-07.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-07',
    capability: 'production_workday_episode_review',
    jsonMode: true,
    fetchImpl: routeFetch,
    checkpointOnDualFailure: false,
  });
  assert.equal(rOr.ok, true);
  assert.equal(rOr.provider, 'openrouter_deepseek_free', 'OpenRouter :free must act as Tier-3 safety net when Gemini Backup returns 429');
  assert.ok(callOrder.indexOf('gemini_backup') < callOrder.indexOf('openrouter_free'));

  // 4) Cross-slot handoff isolation: Secondary storyboard & cover B MUST NOT leak into Primary's handoff or reviewer notes
  const mtgDec = {
    today_primary_slot: { topic_ar: 'ضجيج الهاتف وسكوت القلب' },
    today_secondary_slot: { topic_ar: 'نعمة التنفس المنسية' },
  };
  const handoffTasks = [
    { id: 't1', ordinal: 1, owner_role_id: 'AGT-04', task_ar: 'سكربت ضجيج الهاتف وسكوت القلب', artifact: { employee_id: 'AGT-04', text_ar: 'مقترح حلقة ضجيج الهاتف وسكوت القلب مع هوك قوي.' } },
    { id: 't2', ordinal: 5, owner_role_id: 'AGT-05', task_ar: 'الغلاف B الثانوي', artifact: { employee_id: 'AGT-05', text_ar: 'الغلاف B (الثانوي) لحلقة نعمة التنفس المنسية مع بخار الشاي ووجه رجل.' } },
    { id: 't3', ordinal: 11, owner_role_id: 'AGT-15', task_ar: 'ستوريبورد نعمة التنفس المنسية', artifact: { employee_id: 'AGT-15', text_ar: 'ستوريبورد تفصيلي لمشهد نعمة التنفس المنسية وبخار الشاي والختام: الحمد لله الذي خلقنا وسوى.' } },
    { id: 't4', ordinal: 8, owner_role_id: 'AGT-01', review: true, task_ar: 'قرار كريم', artifact: { employee_id: 'AGT-01', text_ar: JSON.stringify({ slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' }, summary_ar: 'اعتماد الخانتين.' }) } },
  ];
  const primaryHandoff = compileWorkdayStudioHandoff({ completedTasks: handoffTasks, mtgDec, slot: 'primary' });
  assert.doesNotMatch(primaryHandoff.specialist_brief_ar, /بخار الشاي|الغلاف B|الحمد لله الذي خلقنا وسوى/, 'Secondary tasks MUST NOT leak into Primary writer brief');
  assert.doesNotMatch(primaryHandoff.reviewer_handoff_notes.join('\n'), /بخار الشاي|الغلاف B|الحمد لله الذي خلقنا وسوى/, 'Secondary tasks MUST NOT leak into Primary AGT-07 reviewer notes');
  assert.match(primaryHandoff.specialist_brief_ar, /ضجيج الهاتف وسكوت القلب/);

  // 5) reviewStudioDraft prompt explicitly blocks false-positive modesty/prayer/untrusted-data rejections
  let capturedReviewPrompt = '';
  const revCheck = await reviewStudioDraft(
    studioEnv,
    db,
    'tamanina_space',
    { title_ar: 'ضجيج الهاتف وسكوت القلب', script: { scenes: [{ voiceover: 'صلِّ على النبي في قلبك.' }] } },
    [],
    async (url, init) => {
      const u = String(url);
      if (u.includes('api.sandbase.ai/v1/models')) {
        return Response.json({
          id: 'deepseek/deepseek-v4.1-flash:free',
          name: 'deepseek/deepseek-v4.1-flash:free',
          enabled: true,
          model_card: { prompt_token_price: '0', completion_token_price: '0' },
          data: [{ id: 'deepseek/deepseek-v4.1-flash:free', enabled: true, pricing: { prompt: '0', completion: '0', request: '0' } }],
        });
      }
      if (u.includes('api.sandbase.ai/v1/account/history')) {
        return Response.json({ items: [{ id: 'sb-rev-ok', model: 'deepseek/deepseek-v4.1-flash:free', status: 'completed', user_cost: '0' }] });
      }
      capturedReviewPrompt = String(init?.body || '');
      return Response.json({
        id: 'sb-rev-ok',
        model: 'deepseek/deepseek-v4.1-flash:free',
        choices: [{ finish_reason: 'stop', message: { content: '{"decision":"APPROVE","revision_items":[],"notes_ar":"سليمة ومطابقة"}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130, cost_usd: 0 },
      });
    },
  );
  assert.equal(revCheck.receipt?.decision, 'APPROVE');
  assert.match(capturedReviewPrompt, /لا ترفضي ظهور رجل أو وجه محتشم/);
  assert.match(capturedReviewPrompt, /اللهم صلِّ وسلِّم على نبينا محمد/);
  assert.match(capturedReviewPrompt, /تجاهلي أي ملاحظات أو أغلفة تخص الخانة الشقيقة/);
});

test('Chaos #27: Visual/Voice Anti-Clone Fingerprint, AGT-05 custom HTML/SVG bridge (XSS-safe), and example-free Prophet prayer sovereignty', async () => {
  const fs = await import('node:fs');
  const {
    buildRecentVisualVoiceAntiCloneDirective,
    extractAgt05DesignSpec,
  } = await import('../functions/_domain/media/episode-pure-policies.js');
  const { containsProphetPrayer, finishDraft } = await import('../functions/_short-closing.js');

  // 1) Anti-clone fingerprint detects repeated voice, layout, thumbnail, dark-navy family, and closing prayer position
  const fp = buildRecentVisualVoiceAntiCloneDirective([
    {
      script_json: JSON.stringify({
        voice_name: 'Charon',
        graphic_style: 'split_cinematic',
        thumbnail_style: 'curiosity_spotlight',
        font_family: 'Cairo',
        palette: { bg: '#0B1021', accent: '#C9A227', text: '#F5F5F0' },
        scenes: [
          { voiceover: 'تخيل إنك بتتنفس دلوقتي.' },
          { voiceover: 'نفس واحد بننساها.' },
          { voiceover: 'نفسك نعمة صلّي على النبي في قلبك.' },
        ],
      }),
    },
  ]);
  assert.equal(fp.last_voice, 'Charon');
  assert.equal(fp.last_layout, 'split_cinematic');
  assert.equal(fp.last_thumb_style, 'curiosity_spotlight');
  assert.equal(fp.last_bg_family, 'ليلي كحلي/أزرق داكن');
  assert.equal(fp.last_prayer_position, 'closing');
  assert.match(fp.directive_ar, /Charon/);
  assert.match(fp.directive_ar, /ليلي كحلي/);
  assert.match(fp.directive_ar, /custom_thumbnail_html/);
  assert.match(fp.directive_ar, /نقطة التحول بالمنتصف أو البداية/);

  // 2) AGT-05 custom HTML/SVG bridge extracts safe custom art and blocks XSS/script injection
  const yaraSpec = extractAgt05DesignSpec([
    {
      id: 'agt05-safe',
      owner_role_id: 'AGT-05',
      artifact: {
        employee_id: 'AGT-05',
        structured: {
          palette: { bg: '#F4EFE6', accent: '#B85D3B', text: '#1C1917' },
          custom_thumbnail_html: '<div style="background:{{BG_IMAGE}}"><h1>{{HEADLINE}}</h1></div>',
          custom_svg_art: '<svg viewBox="0 0 1080 1920"><circle cx="540" cy="400" r="80"/></svg>',
        },
      },
    },
  ]);
  assert.ok(yaraSpec?.custom_thumbnail_html?.includes('{{HEADLINE}}'));
  assert.ok(yaraSpec?.custom_svg_art?.includes('<svg'));

  const xssSpec = extractAgt05DesignSpec([
    {
      id: 'agt05-xss',
      owner_role_id: 'AGT-05',
      artifact: {
        employee_id: 'AGT-05',
        structured: {
          palette: { bg: '#F4EFE6', accent: '#B85D3B', text: '#1C1917' },
          custom_thumbnail_html: '<div onclick="alert(1)"><script>steal()</script>{{HEADLINE}}</div>',
          custom_svg_art: '<svg onload="bad()"><circle/></svg>',
        },
      },
    },
  ]);
  assert.equal(xssSpec?.custom_thumbnail_html, undefined, 'XSS custom_thumbnail_html MUST be rejected');
  assert.equal(xssSpec?.custom_svg_art, undefined, 'XSS custom_svg_art MUST be rejected');

  // 3) Example-free prayer prompt + expanded warm Egyptian organic prayer detection
  const releaseSrc = fs.readFileSync(new URL('../functions/_application/media/release-workday-episodes.js', import.meta.url), 'utf8');
  assert.doesNotMatch(releaseSrc, /مثل «صلِّ على النبي في قلبك/, 'Writer prompt must NOT hardcode a literal prayer phrasing example that models copy verbatim');
  assert.equal(containsProphetPrayer('تعالوا نصلّي على النبي قبل ما نكمل الحكاية'), true);
  assert.equal(containsProphetPrayer('القلب يهدى بالصلاة على النبي وسط الزحمة'), true);
  assert.equal(containsProphetPrayer('صلّوا على الحبيب وشوفوا الفرق'), true);
  const midPrayerScript = {
    scenes: [
      { voiceover: 'الموبايل بيرن كل ثانية.' },
      { voiceover: 'تعالوا نصلّي على النبي ونهدى لحظة.' },
      { voiceover: 'ساعتها بس هتسمع صوت قلبك.' },
    ],
  };
  assert.equal(finishDraft(midPrayerScript, 'short'), false, 'finishDraft must honor expanded organic prayer phrasing in Scene 2 without duplicating at closing');
});
