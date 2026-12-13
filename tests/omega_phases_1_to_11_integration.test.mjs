import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  runEpisodeLifecycleIntelligenceHook,
  runPreMeetingIntelligenceEnrichment,
  runPostMeetingIntelligenceRecording,
  setOmegaOperatingMode,
} from '../functions/_omega-live-orchestrator.js';
import { runDailyAutomatedAudit } from '../functions/_omega-continuous-assurance.js';
import { summarize24hShadowWindow } from '../functions/_omega-shadow-observer.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';

function makeSqliteDb() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const res = [];
        for (const s of statements) res.push(await s.run());
        sql.exec('COMMIT');
        return res;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { sql, DB };
}

test('Council wires Meta-Controller, Creative Genome/Radar and Shadow Observer without fabricating a scientist forecast', async () => {
  const { sql, DB } = makeSqliteDb();
  const env = {
    DB,
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_EVIDENCE_LEDGER: 'true',
    P2MEDIA_FF_OMEGA_STRATEGY_REGISTRY: 'true',
    P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
    P2MEDIA_FF_OMEGA_EVENT_BUS: 'true',
    P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true',
    P2MEDIA_FF_OMEGA_UPLOAD_RECONCILER: 'true',
    P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
    P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
    P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
    P2MEDIA_FF_OMEGA_FRACTAL: 'true',
  };
  try {
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
      await DB.prepare(stmt.sql).run().catch(() => {});
    }
    sql.exec(`INSERT OR IGNORE INTO creator_channels (id, name, handle, youtube_channel_id, niche_ar, auto_pilot_enabled, character_bible_json, updated_at)
      VALUES ('tamanina_space', 'مساحة طمأنينة', '@tamen94', 'UCtam123', 'قرآن وطمأنينة', 1, '{}', '2026-12-10T10:00:00'),
             ('zozo_crew', 'عائلة زوزو', '@zozoandcrew', 'UCzoz123', 'كوميديا قطط', 0, '{}', '2026-12-10T10:00:00')`);
    sql.exec(`INSERT OR IGNORE INTO creator_episodes (id, channel_id, title_ar, ypp_score, publish_status, views_count, created_at)
      VALUES ('EP-1', 'tamanina_space', 'سورة الرعد وطمأنينة القلب في الصمت', 95, 'published_youtube_verified', 1200, '2026-12-10T09:00:00')`);

    // 1. Transition to SHADOW syncs omega_enabled = 1
    const sh = await setOmegaOperatingMode(DB, env, { nextMode: 'SHADOW', founderApprovalRef: 'FOUNDER-SHD' });
    assert.equal(sh.ok, true);
    assert.equal(sql.prepare("SELECT omega_enabled FROM omega_control_state WHERE id='global'").get().omega_enabled, 1);

    // 2. Pre-meeting enrichment runs Phase 2 Meta-Controller + Phase 3 Future Radar + Phase 8 Shadow Observer
    const pre = await runPreMeetingIntelligenceEnrichment(DB, env, {
      channelId: 'tamanina_space',
      meetingSlot: 'test_slot',
      recentEps: [{ id: 'EP-1', title_ar: 'سورة الرعد وطمأنينة القلب في الصمت', views_count: 1200 }],
      chRow: { name: 'مساحة طمأنينة' },
    });
    assert.equal(pre.active, true);
    assert.equal(pre.meta_method, null, 'preparation alone cannot establish employee strategy');
    assert.equal(pre.future_radar_signals_count, 0);
    assert.equal(pre.stagnation.decision,'NOT_EVALUATED');
    assert.doesNotMatch(pre.shadow_brief_ar,/خالد AGT-14|مضاد الجمود: سليم/);

    const shadowSum = await summarize24hShadowWindow(DB, { windowId: 'window_24h_default', channelId: 'tamanina_space' });
    assert.ok(shadowSum.total_observations >= 1);

    // 3. Post-meeting creative telemetry must not fabricate an episode forecast
    const post = await runPostMeetingIntelligenceRecording(DB, env, {
      channelId: 'tamanina_space',
      meetingId: 'MTG-TEST-1',
      modelUsed: 'gemini-3-flash-preview',
      enrichment: pre,
      decision: {
        today_primary_slot: { topic_ar: 'التوكل في أوقات الضيق والسكينة الليلية', hook_ar: 'ليه الخوف بيكبر بالليل؟', scene_theme: 'serene_moonlight' },
        today_secondary_slot: { topic_ar: 'صبر القلب مع أذكار المساء', hook_ar: 'كلمة واحدة تهدّي قلبك' },
      },
    });
    assert.equal(post.recorded, true);
    assert.equal(post.creative_eval.evidence_class, 'DETERMINISTIC_SCREEN_ONLY');
    assert.equal(post.creative_eval.independent_review, false);
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM omega_creative_genomes WHERE channel_id=?').get('tamanina_space').n, 0);
    const records = sql.prepare("SELECT stage, employees_invoked_json, outcome_status FROM omega_live_execution_records WHERE stage IN ('pre_meeting', 'post_meeting')").all();
    assert.equal(records.length, 2);
    assert.ok(records.every((row) => row.employees_invoked_json === '[]'));
    assert.equal(records.find((row) => row.stage === 'post_meeting').outcome_status, 'DECISION_RECORDED');
    const trace = sql.prepare('SELECT * FROM omega_execution_traces WHERE execution_id=?').get(post.trace_id);
    assert.equal(trace.decision_actually_executed, 0);
    assert.equal(trace.intelligence_changed_decision, 0);
    assert.deepEqual(JSON.parse(trace.resource_consumption_json), { llm_calls: null, spend_usd: null });
    assert.ok(!JSON.parse(trace.activated_intelligence_modules_json).includes('creative_evolution'));
    assert.equal(post.prediction_id, null);
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM omega_predictions WHERE channel_id=?').get('tamanina_space').n, 0);

    // The existing episode hook must not promote ordinary analytics or missing
    // data into a validated lesson, skill, attributed employee, or live gain.
    for (const [data, expected] of [
      [{views:113, avg_pct_viewed:82, ctr_percent:0, subs_gained:-1}, 'ANALYTICS_OBSERVED_NOT_VALIDATED_LEARNING'],
      [{views:null, avg_pct_viewed:'82', ctr_percent:null}, 'PENDING_OUTCOME'],
    ]) {
      const observed = await runEpisodeLifecycleIntelligenceHook(DB, env, {
        stage:'post_analytics_learning', channelId:'tamanina_space', episodeId:'EP-1', officialAnalytics:data,
      });
      assert.equal(observed.outcome_status,expected);
      const hook = sql.prepare('SELECT * FROM omega_live_execution_records WHERE id=?').get(observed.execution_record_id);
      assert.equal(hook.employees_invoked_json,'[]');
      const proof = sql.prepare('SELECT * FROM omega_execution_traces WHERE execution_id=?').get(observed.trace_id);
      assert.equal(proof.decision_actually_executed,0);
      assert.deepEqual(JSON.parse(proof.resource_consumption_json),{llm_calls:null,spend_usd:null});
    }
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM omega_fractal_growth_metrics').get().n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM omega_shadow_observations WHERE category='validated_lesson'").get().n,0);

    // 4. Daily Automated Audit runs Phase 5 Learning Hygiene without inventing scores
    const aud = await runDailyAutomatedAudit(DB, env, { channelId: 'tamanina_space', spareQuotaAvailable: false });
    assert.equal(aud.ok, true);
    assert.equal(aud.overall_status, 'NOT_EXECUTED');
    assert.equal(typeof aud.learning_hygiene.accepted_count, 'number');
  } finally {
    sql.close();
  }
});
