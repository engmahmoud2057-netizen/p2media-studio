import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SHADOW_OBSERVATION_CATEGORIES,
  recordShadowObservation,
  summarize24hShadowWindow,
  buildPhase8TelegramEvidenceReport,
  buildActivationRecommendation,
} from '../functions/_omega-shadow-observer.js';

function createPhase8MockDb() {
  const store = {
    control: { kill_switch_active: 0, kill_epoch: 0 },
    obs: [],
  };
  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          return null;
        },
        async all() {
          if (q.includes('FROM omega_shadow_observations')) {
            return { results: store.obs.filter((o) => o.window_id === a[0] && o.channel_id === a[1]) };
          }
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_shadow_observations')) {
            const isDeferred = q.includes("'deferred_quota_unavailable'");
            store.obs.push(isDeferred
              ? { id: a[0], window_id: a[1], channel_id: a[2], category: 'deferred_quota_unavailable', ref_id: '', summary_ar: a[3], baseline_decision_summary: a[4], shadow_decision_summary: 'DEFERRED_QUOTA_UNAVAILABLE', llm_calls_used: 0, tokens_used: 0, cpu_ms: 0, cost_usd: 0 }
              : { id: a[0], window_id: a[1], channel_id: a[2], category: a[3], ref_id: a[4], summary_ar: a[5], baseline_decision_summary: a[6], shadow_decision_summary: a[7], llm_calls_used: a[8], tokens_used: a[9], cpu_ms: a[10], cost_usd: 0 });
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return { ...makeRunner([]), bind: (...a) => makeRunner(a) };
    },
  };
}

const SHADOW_ENV = {
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_EVIDENCE_LEDGER: 'true',
};

test('Phase 8.1: Shadow observation records all buckets, defers on scarce quota, never mutates production & refuses 1-day sustained claims', async () => {
  assert.equal(SHADOW_OBSERVATION_CATEGORIES.length, 9);
  const db = createPhase8MockDb();

  // Disabled by default -> skipped cleanly
  const off = await recordShadowObservation(db, {}, { window_id: 'w1', channel_id: 'tamanina_space', category: 'independent_discovery', summary_ar: 'x' });
  assert.equal(off.disabled, true);
  assert.equal(off.production_decision_modified, false);

  // Quota unavailable -> defers cleanly without fabricating activity
  const deferred = await recordShadowObservation(db, SHADOW_ENV, { window_id: 'w1', channel_id: 'tamanina_space', quota_unavailable: true });
  assert.equal(deferred.ok, true);
  assert.equal(deferred.deferred, true);
  assert.equal(deferred.category, 'deferred_quota_unavailable');
  assert.equal(deferred.production_decision_modified, false);

  // Record real observation & verify 24h window honesty (elapsedHours=2 < 24 -> NOT marked complete!)
  await recordShadowObservation(db, SHADOW_ENV, { window_id: 'w1', channel_id: 'tamanina_space', category: 'independent_discovery', ref_id: 'D1', summary_ar: 'اكتشاف حقيقي', cpu_ms: 1.2 });
  const sum = await summarize24hShadowWindow(db, { windowId: 'w1', channelId: 'tamanina_space', elapsedHours: 2 });
  assert.equal(sum.full_24h_window_completed, false);
  assert.equal(sum.window_status, 'NO_TIMESTAMPED_OBSERVATIONS');
  assert.equal(sum.sustained_improvement_claimed, false);
  assert.equal(sum.production_decisions_preserved, true);
  assert.equal(sum.counts.deferred_quota_events, 1);
  assert.equal(sum.counts.independent_discoveries, 1);
  assert.equal(sum.actual_resource_usage.additional_cost_usd, 0);
});

test('shadow summary requires persisted UTC observations and does not certify a sparse 24h span', async () => {
  const db=createPhase8MockDb();
  const row=(id,created_at,extras={})=>({id,created_at,shadow_mode:1,ref_id:id,window_id:'test',
    channel_id:'scope',category:'creative_proposal',...extras});
  db.store.obs.push(row('legacy','2026-12-01T14:00:00'),row('unrelated','2026-12-01T01:00:00Z',{channel_id:'wrong'}));
  const summarize=()=>summarize24hShadowWindow(db,{windowId:'test',channelId:'scope',elapsedHours:100});
  assert.equal((await summarize()).observed_distinct_timestamps,0);
  db.store.obs.push(row('first','2026-12-01T01:00:00Z'),row('last','2026-12-02T03:00:00Z',{category:'validated_lesson'}));
  const r=await summarize();
  assert.equal(r.elapsed_hours,26);
  assert.equal(r.window_status,'OBSERVED_SPAN_24H_CONTINUITY_UNVERIFIED');
  assert.equal(r.full_24h_window_completed,false);
  assert.equal(r.counts.validated_lessons,0);
  assert.equal(r.counts.unverified_lesson_observations,1);
});

test('Phase 8.2: Evidence report answers all 9 questions honestly, rejects AGI claims & Activation Recommendation blocks on open P0s', () => {
  const rep = buildPhase8TelegramEvidenceReport({
    channelId: 'tamanina_space',
    openBlockers: ['PROD-BLK-01', 'PROD-BLK-02'],
  });
  assert.equal(rep.ok, true);
  assert.equal(rep.answered_questions, 9);
  assert.equal(rep.claims_agi_or_superintelligence, false);
  assert.equal(rep.claims_sustained_live_improvement_from_one_day, false);
  assert.ok(rep.text_ar.includes('PROD-BLK-01'));
  assert.equal(/AGI|superintelligence|ذكاء\s*خارق/i.test(rep.text_ar), false);

  const rec = buildActivationRecommendation({
    openP0Blockers: ['PROD-BLK-01'],
    components: [
      { name: 'good_comp', demonstrated_value: true, security_passed: true, quality_passed: true, regression_passed: true, resource_passed: true },
      { name: 'bloat_comp', demonstrated_value: false, security_passed: true, quality_passed: true, regression_passed: true, resource_passed: false },
    ],
  });
  assert.equal(rec.live_activation_approved_now, false);
  assert.equal(rec.blocked_by_open_p0_production_findings, true);
  assert.equal(rec.recommendations[0].recommendation, 'BLOCKED_UNTIL_P0_PROD_FIXES_AND_FOUNDER_AUTH');
  assert.equal(rec.recommendations[1].recommendation, 'DO_NOT_ACTIVATE');
});

test('Phase 8.3: Independent 24-task 3-Arm benchmark & 10-link autonomous E2E JSON artifacts pass all acceptance invariants', () => {
  const benchDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../benchmarks');
  const bench = JSON.parse(fs.readFileSync(path.join(benchDir, 'omega_phase8_independent_benchmark_results.json'), 'utf-8'));
  const e2e = JSON.parse(fs.readFileSync(path.join(benchDir, 'omega_phase8_e2e_challenge_results.json'), 'utf-8'));

  assert.ok(bench.total_tasks >= 20);
  assert.ok(bench.protected_held_out_tasks >= 10);
  assert.equal(bench.blinded_subjective_judgment_used, true);
  assert.equal(bench.equivalent_budgets_enforced, true);
  assert.equal(bench.additional_cost_usd, 0);
  assert.equal(bench.live_llm_api_calls_consumed, 0);
  assert.ok(bench.arms.C.all_24_tasks.overall_score > bench.arms.B.all_24_tasks.overall_score);
  assert.ok(bench.arms.B.all_24_tasks.overall_score > bench.arms.A.all_24_tasks.overall_score);
  assert.ok(bench.paired_held_out_deltas_pp.complete_omega_C_vs_baseline_A.ci_low > 0);

  assert.equal(e2e.chain_verified_10_links, true);
  assert.equal(e2e.links['1_autonomous_trigger'].founder_initiated, false);
  assert.ok(e2e.links['2_independent_discovery'].id);
  assert.equal(e2e.links['3_evidence_retrieval'].retriever_used, 'char_ngram_v1');
  assert.equal(e2e.links['9_improved_subsequent_decision'].production_decision_modified, false);
  assert.equal(e2e.links['10_telegram_report'].answered_questions, 9);
  assert.equal(e2e.measured_resources.additional_cost_usd, 0);
});
