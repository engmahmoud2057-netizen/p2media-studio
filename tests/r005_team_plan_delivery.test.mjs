import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  loadLatestKhalidRetrospectiveBrief,
  loadLatestSalmaSelfAuditBrief,
} from '../functions/_application/analytics/competitor-scout-use-cases.js';
import { COUNCIL_BRIEF_BUDGET } from '../functions/_domain/workday/brief-selection-policy.js';

const long = (start) => `${start} ${'كلمة عربية عملية حادة '.repeat(9)}نهاية`;
const KHALID = {
  batch_key: 'a:b:c',
  audited_on_cairo_date: '2027-01-02',
  videos_audited: [1, 2, 3].map((n) => ({ title_ar: `عنوان حلقة منشورة رقم ${n} طويل`, stayed_to_watch_pct: 35.3 })),
  pacing_and_hook_diagnosis_ar: long('تشخيص-خالد'),
  repetition_and_contradiction_alert_ar: long('تحذير-خالد'),
  visual_and_voice_upgrade_ar: long('تطوير-خالد'),
  bold_challenge_for_next_council_ar: long('تحدي-خالد'),
};
const SALMA = {
  pair_key: 'a:b',
  audited_on_cairo_date: '2027-01-02',
  winner_title_ar: 'عنوان الفيديو الرابح الطويل في القناة',
  loser_title_ar: 'عنوان الفيديو الأضعف',
  winner_video_id: 'AAAAAAAAAAA',
  loser_video_id: 'BBBBBBBBBBB',
  winner_ctr_pct: 4.1,
  winner_avg_pct_viewed: 57,
  loser_ctr_pct: 1.2,
  loser_avg_pct_viewed: 30,
  winner_visual_hook_secret_ar: long('سر-سلمى'),
  loser_visual_failure_ar: long('ضعف-سلمى'),
  channel_proven_win_formula_ar: long('معادلة-سلمى'),
  stop_doing_immediately_ar: long('نوقف-سلمى'),
  recommended_next_experiment_ar: long('تجربة-سلمى'),
};

function radarDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE omega_forge_radar_signals(id TEXT, channel_id TEXT, source TEXT, payload_json TEXT, created_at TEXT);
    CREATE TABLE creator_episodes(channel_id TEXT, title_ar TEXT, publish_status TEXT, created_at TEXT);`);
  const add = sql.prepare('INSERT INTO omega_forge_radar_signals VALUES (?,?,?,?,?)');
  add.run('k', 'tamanina_space', 'khalid_channel_retro_audit', JSON.stringify(KHALID), new Date().toISOString());
  add.run('s', 'tamanina_space', 'salma_channel_self_audit', JSON.stringify(SALMA), new Date().toISOString());
  const wrap = (statement, args = []) => ({
    bind: (...next) => wrap(statement, next),
    first: async () => sql.prepare(statement).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(statement).all(...args) }),
  });
  return { prepare: (statement) => wrap(statement) };
}

const wholeLines = (brief) => brief.split('\n').slice(1).every((line) => line.endsWith('نهاية'));

test("the next-council plan survives Khalid's budget as whole lines", async () => {
  for (const maxChars of [1200, 700]) {
    const { brief_ar: brief } = await loadLatestKhalidRetrospectiveBrief(radarDb(), { maxChars });
    assert.ok(brief.length <= maxChars);
    assert.ok(brief.includes(KHALID.bold_challenge_for_next_council_ar), `challenge missing at ${maxChars}`);
    assert.ok(wholeLines(brief), `a line was cut mid-sentence at ${maxChars}`);
  }
});

test("Salma's stop-doing and next experiment survive her budget as whole lines", async () => {
  for (const maxChars of [1200, 750]) {
    const { brief_ar: brief } = await loadLatestSalmaSelfAuditBrief(radarDb(), { maxChars });
    assert.ok(brief.length <= maxChars);
    assert.ok(brief.includes(SALMA.stop_doing_immediately_ar), `stop-doing missing at ${maxChars}`);
    assert.ok(brief.includes(SALMA.recommended_next_experiment_ar), `experiment missing at ${maxChars}`);
    assert.ok(wholeLines(brief), `a line was cut mid-sentence at ${maxChars}`);
  }
});

test('the Council budgets hold the whole plan of both reviewers', async () => {
  const salma = await loadLatestSalmaSelfAuditBrief(radarDb(), { maxChars: COUNCIL_BRIEF_BUDGET.salmaSelfAudit });
  const khalid = await loadLatestKhalidRetrospectiveBrief(radarDb(), { maxChars: COUNCIL_BRIEF_BUDGET.khalidRetro });
  assert.ok(salma.brief_ar.includes(SALMA.channel_proven_win_formula_ar));
  assert.ok(khalid.brief_ar.includes(KHALID.pacing_and_hook_diagnosis_ar));
});
