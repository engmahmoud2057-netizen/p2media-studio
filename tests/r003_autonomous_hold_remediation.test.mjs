import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { cairoNow } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { applyFounderLiveRiskDecision, ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { ensureAutonomousCompanyTables } from '../functions/_autonomous-company.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/api/episodes.js';
import {
  MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS,
  evaluateHoldRemediationEligibility,
  buildAutonomousHoldRemediationDirectiveAr,
} from '../functions/_domain/workday/hold-remediation-policy.js';
import {
  remediateHeldWorkdaySlots,
} from '../functions/_application/workday/hold-remediation-use-case.js';

function makeSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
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

async function seedLiveEnv({ killSwitch = 0 } = {}) {
  const { sql, DB } = makeSqliteD1();
  const sha = 'b'.repeat(40);
  sql.exec(readFileSync(new URL('../migrations/0026_studio_integrity.sql', import.meta.url), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  await ensureAutonomousCompanyTables(DB);
  const cairo = cairoNow();

  sql.exec(`
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = ${killSwitch}, kill_epoch = 1 WHERE id = 'global';
    INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
      VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 1, 0, '${sha}', '${cairo.iso}');
    INSERT OR REPLACE INTO creator_channels (id, name, handle, youtube_channel_id, niche_ar, default_dialect, character_bible_json, auto_pilot_enabled, updated_at)
    VALUES ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'UC-TAMANINA-FIXTURE', 'خواطر إيمانية هادئة', 'egyptian', '{"religious_policy":{"verified_quran_api_only":true}}', 1, '${cairo.iso}');
  `);

  const env = {
    DB,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    GEMINI_API_KEY: 'offline-fixture-key',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
  };
  if (!killSwitch) {
    const bind = await applyFounderLiveRiskDecision(DB, env, { commitSha: sha, correlationId: 'OMG-HREM-BIND' });
    assert.equal(bind.ok, true);
  }
  return { sql, DB, env, cairo, sha };
}

test('R003 Autonomous Hold Remediation #1: Layla (#14) REJECT/HOLD keeps R1 strictly held (0 writer calls) AND triggers distinct Council remediation revision R1-rem-1', async () => {
  const { sql, DB, env, cairo, sha } = await seedLiveEnv();
  const wdId = 'WD-HREM-01';
  const wdCorr = 'OMG-WD-HREM-01';
  const mtgId = `CMTG-PUB:tamanina_space:${cairo.date}`;

  sql.prepare(
    `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', '{}', '[]', ?, 'gemini-3.8-flash', ?)`
  ).run(
    mtgId,
    cairo.date,
    JSON.stringify({
      model_generated: true,
      sovereign_episode_count: 1,
      provenance: { response_id: 'mtg-hrem-01', cost_usd: 0 },
      today_primary_slot: { topic_ar: 'جار قديم علّمني معنى الصبر', verse_mode: 'REFLECTION_ONLY' },
    }),
    cairo.iso,
  );
  sql.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'COMPLETED', ?, ?, ?)`
  ).run(
    `founder-live-workday:tamanina_space:${cairo.date}`,
    wdCorr,
    JSON.stringify({
      workday_id: wdId,
      date: cairo.date,
      commit_sha: sha,
      sovereign_episode_count: 1,
      council: { employee_id: 'AGT-01', receipt: { response_id: 'wd-c-01', cost_usd: 0 } },
    }),
    cairo.iso,
    cairo.iso,
  );
  // Seed realistic workday tasks in omega_tasks (#2 Salma, #9 Kareem, #14 Layla REJECT / HOLD on primary slot)
  const insertTask = sql.prepare(
    `INSERT INTO omega_tasks
      (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES (?, 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 1, 0, 2, ?, ?, '', ?, ?)`
  );
  insertTask.run(
    `OMG-TSK-${wdId}-2-AGT-03`,
    wdCorr,
    JSON.stringify({
      task_id: `OMG-TSK-${wdId}-2-AGT-03`,
      ordinal: 2,
      slot: 'primary',
      owner_role_id: 'AGT-03',
      task_ar: 'فحص أداء الفيديوهات وتحديد الأنماط الضعيفة',
      artifact: {
        employee_id: 'AGT-03',
        text_ar: 'تحذير سلمى (#2): نمط الجار القديم جاب أضعف CTR في القناة ويجب استبداله بتباين #101820 + #F5F1E8.',
        receipt: { response_id: 'r-02', cost_usd: 0, provider: 'google_gemini', model: 'gemini-3.8-flash' },
      },
    }),
    cairo.iso,
    cairo.iso,
  );
  insertTask.run(
    `OMG-TSK-${wdId}-9-AGT-01`,
    wdCorr,
    JSON.stringify({
      task_id: `OMG-TSK-${wdId}-9-AGT-01`,
      ordinal: 9,
      slot: 'primary',
      owner_role_id: 'AGT-01',
      review: true,
      task_ar: 'القرار التنفيذي للوردية',
      artifact: {
        employee_id: 'AGT-01',
        text_ar: JSON.stringify({
          decision_ar: 'قرار كريم (#9): اعتماد تحذير سلمى (#2) واستبدال قصة الجار القديم بثانيتين سكوت قبل الغضب.',
          approved_topic_ar: 'ثانيتين سكوت قبل الغضب يغيّروا اليوم',
          slot_decisions: { primary: 'APPROVE_SLOT' },
        }),
        receipt: { response_id: 'r-09', cost_usd: 0, provider: 'google_gemini', model: 'gemini-3.8-flash' },
      },
    }),
    cairo.iso,
    cairo.iso,
  );
  insertTask.run(
    `OMG-TSK-${wdId}-14-AGT-11`,
    wdCorr,
    JSON.stringify({
      task_id: `OMG-TSK-${wdId}-14-AGT-11`,
      ordinal: 14,
      slot: 'primary',
      owner_role_id: 'AGT-11',
      review: false,
      task_ar: 'بوابة الجودة النهائية للخانة الأولى',
      artifact: {
        employee_id: 'AGT-11',
        text_ar: JSON.stringify({
          slot: 'primary',
          workday_id: wdId,
          revision: `${wdId}-rev1`,
          verdict: 'REJECT / HOLD',
          reason_ar: 'مرفوض لحين تنفيذ تعديلات كريم (#9) واستبدال قصة الجار القديم.',
        }),
        receipt: { response_id: 'r-14', cost_usd: 0, provider: 'google_gemini', model: 'gemini-3.8-flash' },
      },
    }),
    cairo.iso,
    cairo.iso,
  );

  // Step A: Release gate MUST strictly hold R1 with 0 episodes released
  const releaseRes = await releaseEpisodesFromCompletedWorkday(env, {
    channelId: 'tamanina_space',
    slots: ['primary'],
    workdayDate: cairo.date,
  });
  assert.equal(releaseRes.ok, false);
  const heldPrimary = releaseRes.released.find((r) => r.slot === 'primary');
  assert.equal(heldPrimary.status, 'HOLD_FOR_PRODUCTION_RELEASE');
  assert.equal(heldPrimary.decided_by, 'AGT-11');
  assert.equal(heldPrimary.blocking_ordinal, 14);
  const epCount = sql.prepare('SELECT COUNT(*) AS c FROM creator_episodes').get().c;
  assert.equal(epCount, 0, 'Held R1 MUST NOT create or publish any episode');

  // Step B: Autonomous hold-remediation reconvenes Council on a NEW distinct revision (R1-rem-1)
  const councilCalls = [];
  const remRes = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    studioRelease: releaseRes,
    conveneMeetingFn: async (_env, opts) => {
      councilCalls.push(opts);
      return { ok: true, meeting_id: `CMTG-REM:tamanina_space:${cairo.date}:primary:r1` };
    },
  });

  assert.equal(remRes.ok, true);
  assert.equal(remRes.status, 'HOLD_REMEDIATION_DISPATCHED');
  assert.equal(councilCalls.length, 1, 'Council must be reconvened exactly once for Round 1');
  assert.equal(councilCalls[0].meetingSlot, 'autonomous_hold_remediation');
  assert.equal(councilCalls[0].remediationContext.slot, 'primary');
  assert.equal(councilCalls[0].remediationContext.round, 1);
  assert.equal(councilCalls[0].remediationContext.held_revision, `${wdId}-rev1`);
  assert.equal(councilCalls[0].remediationContext.resolves_revision, `${wdId}-rev1`);
  assert.equal(councilCalls[0].remediationContext.remediation_revision, `${wdId}-rev1-rem-1`);
  assert.match(councilCalls[0].directiveAr, /تعديلات كريم/);
  assert.match(councilCalls[0].directiveAr, /AGT-11/);

  // Original R1 hold remains untouched, while ledger tracks remediation Round 1
  const ledgerRow = sql.prepare(
    `SELECT status, response_json FROM omega_idempotency_keys WHERE scope = 'workday_hold_remediation' LIMIT 1`
  ).get();
  assert.equal(ledgerRow.status, 'REMEDIATION_DISPATCHED');
  assert.equal(JSON.parse(ledgerRow.response_json).rounds, 1);
});

test('R003 Autonomous Hold Remediation #2: Hajar (AGT-07) post-draft HARD_HOLD is picked up from D1 and triggers bounded remediation', async () => {
  const { sql, env, cairo } = await seedLiveEnv();
  sql.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'studio_workday_release', 'tamanina_space', 'OMG-REL-H7', 'COMPLETED_REJECTED', ?, ?, ?)`
  ).run(
    `studio-workday-release:tamanina_space:${cairo.date}:primary`,
    JSON.stringify({
      slot: 'primary',
      code: 'HARD_HOLD',
      status: 'HOLD_FOR_PRODUCTION_RELEASE',
      decided_by: 'AGT-07',
      notes: ['يوجد وعد غير موثق في المشهد الثاني — يلزم استبداله بصياغة شرعية منضبطة.'],
      workday_id: 'WD-H7-01',
      revision: 'WD-H7-01-rev1',
    }),
    cairo.iso,
    cairo.iso,
  );

  const calls = [];
  const res = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    conveneMeetingFn: async (_env, opts) => {
      calls.push(opts);
      return { ok: true, meeting_id: 'CMTG-REM-H7-R1' };
    },
  });

  assert.equal(res.status, 'HOLD_REMEDIATION_DISPATCHED');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].remediationContext.decided_by, 'AGT-07');
  assert.match(calls[0].directiveAr, /صياغة شرعية منضبطة/);
});

test('R003 Autonomous Hold Remediation #3: Zero-progress guard stops duplicate rejection reason immediately AND max-2 cap stops Round 3 with visible escalation', async () => {
  const { env, cairo } = await seedLiveEnv();
  let calls = 0;
  const mockConvene = async () => {
    calls += 1;
    return { ok: true, meeting_id: `CMTG-REM-${calls}` };
  };

  // Round 1 with reason A -> dispatched
  const r1 = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    heldSlots: [{
      slot: 'primary',
      status: 'HOLD_FOR_PRODUCTION_RELEASE',
      reason_code: 'HARD_HOLD',
      decided_by: 'AGT-11',
      blocking_ordinal: 14,
      reason_ar: 'نفس العيب المتكرر أ',
      workday_id: 'WD-ZP-1',
      revision: 'WD-ZP-1-rev1',
    }],
    conveneMeetingFn: mockConvene,
  });
  assert.equal(r1.remediations[0].action, 'REMEDIATION_DISPATCHED');
  assert.equal(calls, 1);

  // Repeat EXACT SAME reason A -> MUST stop immediately with HOLD_REMEDIATION_ZERO_PROGRESS!
  const rDup = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    heldSlots: [{
      slot: 'primary',
      status: 'HOLD_FOR_PRODUCTION_RELEASE',
      reason_code: 'HARD_HOLD',
      decided_by: 'AGT-11',
      blocking_ordinal: 14,
      reason_ar: 'نفس العيب المتكرر أ',
      workday_id: 'WD-ZP-1',
      revision: 'WD-ZP-1-rev1',
    }],
    conveneMeetingFn: mockConvene,
  });
  assert.equal(rDup.remediations[0].action, 'STOPPED');
  assert.equal(rDup.remediations[0].stop_code, 'HOLD_REMEDIATION_ZERO_PROGRESS');
  assert.equal(rDup.remediations[0].escalated, true);
  assert.equal(calls, 1, 'Zero-progress guard must prevent duplicate Council call');

  // Now test distinct reasons hitting MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS = 2 on secondary slot
  const s1 = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    heldSlots: [{ slot: 'secondary', reason_code: 'HARD_HOLD', decided_by: 'AGT-11', reason_ar: 'سبب مختلف 1', workday_id: 'WD-CAP', revision: 'WD-CAP-r1' }],
    conveneMeetingFn: mockConvene,
  });
  const s2 = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    heldSlots: [{ slot: 'secondary', reason_code: 'HARD_HOLD', decided_by: 'AGT-07', reason_ar: 'سبب مختلف 2', workday_id: 'WD-CAP', revision: 'WD-CAP-r2' }],
    conveneMeetingFn: mockConvene,
  });
  const s3 = await remediateHeldWorkdaySlots(env, {
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    heldSlots: [{ slot: 'secondary', reason_code: 'HARD_HOLD', decided_by: 'AGT-07', reason_ar: 'سبب مختلف 3', workday_id: 'WD-CAP', revision: 'WD-CAP-r3' }],
    conveneMeetingFn: mockConvene,
  });

  assert.equal(MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS, 2);
  assert.equal(s1.remediations[0].action, 'REMEDIATION_DISPATCHED');
  assert.equal(s2.remediations[0].action, 'REMEDIATION_DISPATCHED');
  assert.equal(s3.remediations[0].action, 'STOPPED');
  assert.equal(s3.remediations[0].stop_code, 'HOLD_REMEDIATION_EXHAUSTED');
  assert.equal(s3.remediations[0].escalated, true);
  assert.equal(calls, 3, 'Max 2 rounds on secondary + 1 on primary = 3 total calls');
});

test('R003 Autonomous Hold Remediation #4: Non-remediable policy holds (HOLD_DAY, BILLING_BLOCKED, REVIEW_CONTEXT_CAPACITY_EXCEEDED, kill_switch) NEVER trigger remediation', async () => {
  const { env, cairo } = await seedLiveEnv();
  let calls = 0;

  for (const blockedCase of [
    { slot: 'primary', reason_code: 'HOLD_DAY', reason_ar: 'إيقاف يومي تنفيذي' },
    { slot: 'primary', reason_code: 'BILLING_BLOCKED', reason_ar: 'تجاوز سقف الصرف' },
    { slot: 'primary', reason_code: 'HARD_HOLD', notes: ['REVIEW_CONTEXT_CAPACITY_EXCEEDED'], reason_ar: 'REVIEW_CONTEXT_CAPACITY_EXCEEDED' },
  ]) {
    const res = await remediateHeldWorkdaySlots(env, {
      channelId: 'tamanina_space',
      workdayDate: cairo.date,
      heldSlots: [blockedCase],
      conveneMeetingFn: async () => { calls += 1; return { ok: true }; },
    });
    assert.equal(res.remediations[0].action, 'STOPPED');
    assert.equal(res.remediations[0].stop_code, 'NON_REMEDIABLE_POLICY_HOLD');
  }
  assert.equal(calls, 0);

  // Kill switch active must block immediately
  const killed = await seedLiveEnv({ killSwitch: 1 });
  const kRes = await remediateHeldWorkdaySlots(killed.env, {
    channelId: 'tamanina_space',
    workdayDate: killed.cairo.date,
    heldSlots: [{ slot: 'primary', reason_code: 'HARD_HOLD', reason_ar: 'سبب عادي' }],
    conveneMeetingFn: async () => { calls += 1; return { ok: true }; },
  });
  assert.equal(kRes.remediations[0].stop_code, 'RUNTIME_CONTROLS_BLOCKED');
  assert.equal(calls, 0);

  // Pure domain eligibility unit check
  const dir = buildAutonomousHoldRemediationDirectiveAr({
    channelId: 'tamanina_space',
    workdayDate: cairo.date,
    slot: 'primary',
    eligibility: evaluateHoldRemediationEligibility({
      slotHold: { slot: 'primary', decided_by: 'AGT-11', blocking_ordinal: 14, reason_ar: 'تعديل الهوك' },
    }),
  });
  assert.match(dir, /resolves_revision=/);
});

test('R003 Autonomous Hold Remediation #5: Concurrent heartbeats racing on the same held slot dispatch Council remediation EXACTLY ONCE (CAS guard)', async () => {
  const { env, cairo } = await seedLiveEnv();
  let calls = 0;
  const heldSlot = {
    slot: 'primary',
    status: 'HOLD_FOR_PRODUCTION_RELEASE',
    reason_code: 'HARD_HOLD',
    decided_by: 'AGT-11',
    blocking_ordinal: 14,
    reason_ar: 'تعارض في الافتتاحية يلزم تعديله.',
    workday_id: 'WD-RACE-01',
    revision: 'WD-RACE-01-rev1',
  };
  const slowConvene = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 25));
    return { ok: true, meeting_id: `CMTG-REM-RACE-${calls}` };
  };

  const [a, b] = await Promise.all([
    remediateHeldWorkdaySlots(env, { channelId: 'tamanina_space', workdayDate: cairo.date, heldSlots: [heldSlot], conveneMeetingFn: slowConvene }),
    remediateHeldWorkdaySlots(env, { channelId: 'tamanina_space', workdayDate: cairo.date, heldSlots: [heldSlot], conveneMeetingFn: slowConvene }),
  ]);

  assert.equal(calls, 1, 'Exactly one concurrent worker may dispatch the remediation round');
  const actions = [a.remediations[0].action, b.remediations[0].action].sort();
  assert.ok(actions.includes('REMEDIATION_DISPATCHED'));
  assert.ok(actions.includes('SKIPPED_CONCURRENT_CLAIM') || actions.includes('STOPPED'));
});
