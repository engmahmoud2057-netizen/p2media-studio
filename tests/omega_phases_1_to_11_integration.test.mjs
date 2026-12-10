import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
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

test('Phases 2, 3, 4, 5, 8 runtime hooks wire Meta-Controller, Creative Genome/Radar, Scientist Prediction & Shadow Observer cleanly without mock fabrication', async () => {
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
    assert.equal(pre.meta_method, 'BOUNDED_COLLABORATION');
    assert.ok(pre.future_radar_signals_count >= 1);

    const shadowSum = await summarize24hShadowWindow(DB, { windowId: 'window_24h_default', channelId: 'tamanina_space' });
    assert.ok(shadowSum.total_observations >= 1);

    // 3. Post-meeting runs Phase 3 Independent Novelty Critic + Phase 4 Immutable Prediction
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
    assert.ok(post.creative_eval);
    assert.ok(post.prediction_id);
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM omega_predictions WHERE channel_id=?').get('tamanina_space').n, 1);

    // 4. Daily Automated Audit runs Phase 5 Learning Hygiene without inventing scores
    const aud = await runDailyAutomatedAudit(DB, env, { channelId: 'tamanina_space', spareQuotaAvailable: false });
    assert.equal(aud.ok, true);
    assert.equal(aud.overall_status, 'NOT_EXECUTED');
    assert.equal(typeof aud.learning_hygiene.accepted_count, 'number');
  } finally {
    sql.close();
  }
});
