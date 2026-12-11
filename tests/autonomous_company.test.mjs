import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES,
  FORBIDDEN_AUTONOMOUS_SCOPES,
  proposeAutonomousInitiative,
  recordEmployeeDecision,
  recordIndividualEmployeeMemory,
  runEndOfDayCompanyReview,
  runProactiveProblemDetection,
  validateAutonomousImprovementScope,
} from '../functions/_autonomous-company.js';
import { onRequest as companyOps } from '../functions/api/company-ops.js';
import { resolveCronJob } from '../cron_dispatcher/src/index.js';

function createStatefulMockDb({ todayEpisodes = [], qaBlocked = [], jobs = [], dlCount = 0 } = {}) {
  const decisions = [];
  const initiatives = [];
  const mems = [];
  const incidents = [];
  const telegramChat = [];
  const claims = new Map();

  return {
    decisions,
    initiatives,
    mems,
    incidents,
    telegramChat, claims,
    async batch() { return []; },
    prepare(sql) {
      const s = String(sql || '');
      return {
        async run() { return { success: true }; },
        bind(...args) {
          return {
            async run() {
              if (s.includes('INSERT OR IGNORE INTO omega_idempotency_keys')) {
                if (claims.has(args[0])) return { success: true, meta: { changes: 0 } };
                claims.set(args[0], { status: 'IN_PROGRESS', response_json: '{}' });
                return { success: true, meta: { changes: 1 } };
              } else if (s.includes('UPDATE omega_idempotency_keys')) {
                claims.set(args[3], { status: args[0], response_json: args[1] });
                return { success: true, meta: { changes: 1 } };
              } else if (s.includes('INSERT INTO company_decision_ledger')) {
                decisions.push({
                  id: args[0], channel_id: args[1], decision_date: args[2], employee_id: args[3],
                  decision_type: args[4], decision_summary_ar: args[5], rationale_ar: args[6],
                  evidence_cited_json: args[7], memory_ids_applied_json: args[8], outcome_status: args[9], created_at: args[10],
                });
              } else if (s.includes('INSERT OR IGNORE INTO employee_individual_memory')) {
                if (!mems.some((m) => m.channel_id === args[1] && m.employee_id === args[2] && m.lesson_ar === args[4])) {
                  mems.push({
                    id: args[0], channel_id: args[1], employee_id: args[2], lesson_date: args[3],
                    lesson_ar: args[4], evidence_source: args[5], times_applied: 0,
                    last_applied_decision_id: '', last_applied_at: '', created_at: args[6],
                  });
                }
              } else if (s.includes('UPDATE employee_individual_memory')) {
                const mem = mems.find((m) => m.id === args[2]);
                if (mem) {
                  mem.times_applied += 1;
                  mem.last_applied_decision_id = args[0];
                  mem.last_applied_at = args[1];
                }
              } else if (s.includes('INSERT INTO company_initiatives')) {
                initiatives.push({
                  id: args[0], channel_id: args[1], proposal_date: args[2], proposed_by_agent_id: args[3],
                  title_ar: args[4], rationale_ar: args[5], evidence_basis_ar: args[6], scope_category: args[7], status: 'APPROVED_WITHIN_SCOPE', created_at: args[8],
                });
              } else if (s.includes('INSERT INTO company_incidents_and_accountability')) {
                incidents.push({
                  id: args[0], channel_id: args[1], incident_date: args[2], detected_by_agent_id: args[3],
                  owner_agent_id: args[4], severity: args[5], problem_ar: args[6], root_cause_ar: args[7],
                  remediation_action_ar: args[8], status: args[9], created_at: args[10],
                });
              } else if (s.includes('INSERT INTO creator_telegram_chat')) {
                telegramChat.push({ id: args[0], text: args[3], action: args[4] });
              }
              return { success: true };
            },
            async first() {
              if (s.includes('FROM omega_idempotency_keys')) return claims.get(args[0]) || null;
              if (s.includes('FROM creator_telegram_chat')) return telegramChat.find(x => x.action === args[1]) || null;
              if (s.includes('FROM creator_channels')) {
                return { id: 'zozo_crew', name: 'عائلة زوزو', handle: '@ZozoAndCrew', subscribers: 16, views_28d: 1840, watch_hours_28d: 8.4, avg_pct_viewed: 81.2 };
              }
              if (s.includes('COUNT(*) AS c FROM yt_reporting_downloads')) {
                return { c: dlCount };
              }
              if (s.includes('FROM creator_portfolio_strategy')) {
                return { channel_id: 'zozo_crew', proven_pct: 60, variation_pct: 30, experimental_pct: 10 };
              }
              return null;
            },
            async all() {
              if (s.includes("publish_status = 'qa_blocked_needs_fix'")) return { results: qaBlocked };
              if (s.includes('FROM creator_episodes WHERE channel_id = ? AND created_at LIKE ?')) return { results: todayEpisodes };
              if (s.includes('FROM yt_reporting_jobs')) return { results: jobs };
              if (s.includes('FROM company_incidents_and_accountability')) return { results: incidents };
              if (s.includes('FROM company_decision_ledger')) return { results: decisions };
              if (s.includes('FROM company_initiatives')) return { results: initiatives };
              if (s.includes('FROM employee_individual_memory')) return { results: mems };
              return { results: [] };
            },
          };
        },
      };
    },
  };
}

test('Governance Guard: approves creative/method scopes and strictly blocks budget, QA weakening, policy, and unapproved code deploys', () => {
  assert.ok(ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES.includes('hook_technique'));
  assert.ok(ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES.includes('comedy_craft'));
  assert.ok(ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES.includes('publish_time_experiment'));

  const ok = validateAutonomousImprovementScope({
    scope_category: 'hook_technique',
    title_ar: 'اختبار هوك أسرع في أول 1.2 ثانية',
    rationale_ar: 'بناءً على احتفاظ المشاهدات فوق 75%',
  });
  assert.equal(ok.approved, true);

  for (const forbiddenScope of FORBIDDEN_AUTONOMOUS_SCOPES) {
    assert.throws(
      () => validateAutonomousImprovementScope({ scope_category: forbiddenScope, title_ar: 'تجربة', rationale_ar: 'سبب' }),
      /GOVERNANCE_SCOPE_VIOLATION/,
    );
  }
  assert.throws(
    () => validateAutonomousImprovementScope({
      scope_category: 'creative_method',
      title_ar: 'تخفيف معيار الجودة لتمرير الحلقة',
      rationale_ar: 'خفض حد الجودة',
    }),
    /GOVERNANCE_SCOPE_VIOLATION/,
  );
});

test('Persistent Individual Employee Memory + Causal Decision Traceability updates times_applied & last_applied_decision_id', async () => {
  const db = createStatefulMockDb();
  const mem = await recordIndividualEmployeeMemory(db, {
    channelId: 'zozo_crew',
    employeeId: 'AGT-04',
    lessonAr: 'افتتاحية الشورت بموقف مفاجئ في 1.2 ثانية ترفع الإكمال.',
    evidenceSource: 'EP-LIVE-01',
  });
  assert.ok(mem?.id.startsWith('EMEM-'));
  assert.equal(db.mems[0].times_applied, 0);

  const dec = await recordEmployeeDecision(db, {
    channelId: 'zozo_crew',
    employeeId: 'AGT-04',
    decisionType: 'episode_script_creation',
    decisionSummaryAr: 'تطبيق هوك فوري 1.2 ثانية في حلقة سمبو',
    rationaleAr: 'الالتزام بالدرس المستفاد من EP-LIVE-01',
    memoryIdsApplied: [mem.id],
  });
  assert.ok(dec?.id.startsWith('DEC-'));
  assert.equal(db.mems[0].times_applied, 1);
  assert.equal(db.mems[0].last_applied_decision_id, dec.id);
});

test('Proactive Problem Watchdog detects real quota_wait & QA blocks with accountable owners and avoids fake incidents when clean', async () => {
  const dirtyDb = createStatefulMockDb({
    todayEpisodes: [{ id: 'EP-Q1', title_ar: 'حلقة متوقفة', publish_status: 'quota_wait_retry' }],
    qaBlocked: [{ id: 'EP-QA9', title_ar: 'حلقة مرفوضة', qa_report_json: JSON.stringify({ score: 62, issues: ['ثبات الشخصيات ضعيف'] }), remediation_count: 1 }],
  });
  const dirtyRes = await runProactiveProblemDetection({ DB: dirtyDb }, { channelId: 'zozo_crew' });
  assert.equal(dirtyRes.ok, true);
  assert.ok(dirtyRes.incidents.some((i) => i.owner_agent_id === 'AGT-04' && i.status === 'OBSERVED_QUOTA_WAIT'));
  assert.ok(dirtyRes.incidents.some((i) => i.owner_agent_id === 'AGT-15' && i.status === 'BLOCKED_AWAITING_RERENDER'));

  const cleanDb = createStatefulMockDb({ todayEpisodes: [], qaBlocked: [] });
  const cleanRes = await runProactiveProblemDetection({ DB: cleanDb }, { channelId: 'zozo_crew' });
  assert.equal(cleanRes.ok, true);
  // On clean DB without missing infra probes (no GEMINI/CF keys set), check zero fake episode/qa incidents exist
  assert.equal(cleanRes.incidents.some((i) => i.owner_agent_id === 'AGT-04' || i.owner_agent_id === 'AGT-15'), false);
});

test('11:00 PM Cairo EOD Founder Report does not claim actual costs without usage evidence', async () => {
  const db = createStatefulMockDb({ todayEpisodes: [] });
  await proposeAutonomousInitiative(db, {
    channelId: 'zozo_crew',
    proposedByAgentId: 'AGT-03',
    titleAr: 'مقارنة هوك الصدمة مقابل هوك الحوار السريع',
    rationaleAr: 'زيادة الاحتفاظ بأول 3 ثواني',
    evidenceBasisAr: 'تحليل 15 Short',
    scopeCategory: 'hook_technique',
  });
  const eod = await runEndOfDayCompanyReview({ DB: db }, { channelId: 'zozo_crew', sendTelegram: false });
  assert.equal(eod.ok, true);
  assert.equal(eod.published_today_count, 0);
  assert.ok(eod.report_preview_ar.includes('لم يتم نشر فيديوهات جديدة على يوتيوب اليوم بعد'));
  assert.ok(eod.report_preview_ar.includes('التكلفة الإجمالية غير مقاسة'));
  assert.ok(!eod.report_preview_ar.includes('التكلفة الفعلية: $0.00'));
  assert.ok(eod.report_preview_ar.includes('مقارنة هوك الصدمة'));
});

test('Cloudflare Cron Dispatcher routes 21:00 UTC (11:00 PM Cairo) directly to Tarek EOD Founder Report on /api/company-ops', () => {
  const eodJob = resolveCronJob('0 7,14,17,21 * * *', Date.UTC(2026, 11, 8, 21, 0, 0));
  assert.equal(eodJob?.label, '11:00_PM_CAIRO_EOD_FOUNDER_REPORT');
  assert.equal(eodJob?.type, 'pages_api');
  assert.equal(eodJob?.path, '/api/company-ops');
  assert.equal(eodJob?.body?.action, 'evening_founder_report');
  assert.equal(eodJob?.body?.send_telegram, true);

  const morningJob = resolveCronJob('0 7,14,17,21 * * *', Date.UTC(2026, 11, 8, 7, 0, 0));
  assert.equal(morningJob?.workflow, 'creator_os_morning_briefing.yml');
  const short1 = resolveCronJob('0 7,14,17,21 * * *', Date.UTC(2026, 11, 8, 14, 0, 0));
  assert.equal(short1?.workflow, 'creator_os_studio.yml');
  const short2 = resolveCronJob('0 7,14,17,21 * * *', Date.UTC(2026, 11, 8, 17, 0, 0));
  assert.equal(short2?.workflow, 'creator_os_studio.yml');
});

test('actual company-ops report entrypoint requires a verified private Telegram receipt and never replays', async (t) => {
  let sends = 0;
  let correctChat = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).hostname, 'api.telegram.org');
    assert.equal(JSON.parse(init.body).chat_id, '12345');
    sends += 1;
    return Response.json({ ok: true, result: { message_id: 123, chat: { id: correctChat ? 12345 : 1, type: 'private' } } });
  });
  const call = (DB) => companyOps({
    request: new Request('https://example.test/api/company-ops', {
      method: 'POST', headers: { Authorization: 'Bearer fixture-bridge' },
      body: JSON.stringify({ action: 'evening_founder_report', channel_id: 'tamanina_space' }),
    }),
    env: { DB, P2MEDIA_RUNTIME_ENV: 'production', TELEGRAM_FOUNDER_CHAT_ID: '12345',
      TELEGRAM_BOT_TOKEN: '12345678:' + 'a'.repeat(36), STUDIO_BRIDGE_KEY: 'fixture-bridge' },
  });
  const failed = createStatefulMockDb();
  assert.equal((await call(failed)).status, 500);
  assert.equal([...failed.claims.values()][0].status, 'DELIVERY_UNVERIFIED');
  assert.equal((await call(failed)).status, 500);
  assert.equal(sends, 1);
  assert.equal(failed.telegramChat.length, 0);
  correctChat = true;
  const passed = createStatefulMockDb();
  const [one, duplicate] = await Promise.all([call(passed), call(passed)]);
  assert.equal(sends, 2);
  assert.equal([one.status, duplicate.status].includes(200), true);
  const replay = await call(passed);
  assert.equal(replay.status, 200);
  const data = await replay.json();
  assert.equal(data.code, 'EOD_ALREADY_DELIVERED');
  assert.equal(data.telegram_delivery.message_id, 123);
  assert.equal(sends, 2);
});
