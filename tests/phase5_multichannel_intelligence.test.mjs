import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CENTRAL_PROVIDER_POOLS,
  assertZeroCrossChannelContamination,
  enqueueOrCheckpointProductionJob,
  generateMultiChannelDailyFounderReport,
  loadChannelContextEnvelope,
  reconcileChannelResourceReservation,
  recoverPausedChannelJobs,
  releaseChannelResourceReservation,
  reserveChannelResourceAtomic,
  resolveChannelFromFounderMessage,
} from '../functions/_multichannel-intelligence.js';
import { onRequest as mcOpsHandler } from '../functions/api/multichannel-ops.js';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';

function createMultiChannelDb() {
  const channels = [
    { id: 'zozo_crew', name: 'عائلة زوزو', handle: '@ZozoAndCrew', youtube_channel_id: 'UC_ZOZO', default_dialect: 'egyptian', audience_mode: 'NOT_MADE_FOR_KIDS', auto_pilot_enabled: 1, subscribers: 18, views_28d: 3106, avg_pct_viewed: 28.6, character_bible_json: JSON.stringify({ characters: [{ id: 'zozo', name_ar: 'زوزو', locked_voice: 'Aoede' }] }) },
    { id: 'cars_world', name: 'عالم السيارات', handle: '@CarsWorldEG', youtube_channel_id: 'UC_CARS', default_dialect: 'egyptian', audience_mode: 'NOT_MADE_FOR_KIDS', auto_pilot_enabled: 1, subscribers: 120, views_28d: 8400, avg_pct_viewed: 68.0, character_bible_json: JSON.stringify({ characters: [{ id: 'narrator', name_ar: 'الراوي', locked_voice: 'Charon' }] }) },
    { id: 'faith_journey', name: 'رحلة الإيمان', handle: '@FaithJourneyAR', youtube_channel_id: 'UC_FAITH', default_dialect: 'arabic', audience_mode: 'NOT_MADE_FOR_KIDS', auto_pilot_enabled: 0, subscribers: 45, views_28d: 1200, avg_pct_viewed: 74.0, character_bible_json: JSON.stringify({ characters: [] }) },
  ];
  const empMems = [
    { id: 'EMEM-Z1', channel_id: 'zozo_crew', employee_id: 'AGT-04', lesson_ar: 'درس زوزو الخاص فقط', evidence_source: 'EP-Z1', times_applied: 2 },
    { id: 'EMEM-C1', channel_id: 'cars_world', employee_id: 'AGT-04', lesson_ar: 'درس عالم السيارات الخاص فقط', evidence_source: 'EP-C1', times_applied: 1 },
  ];
  const decisions = [
    { id: 'DEC-Z1', channel_id: 'zozo_crew', decision_date: '2026-12-08', employee_id: 'AGT-01', decision_summary_ar: 'قرار زوزو', rationale_ar: 'بيانات زوزو' },
    { id: 'DEC-C1', channel_id: 'cars_world', decision_date: '2026-12-08', employee_id: 'AGT-01', decision_summary_ar: 'قرار عالم السيارات', rationale_ar: 'بيانات السيارات' },
  ];
  const episodes = [
    { id: 'EP-Z1', channel_id: 'zozo_crew', format: 'short', dialect: 'egyptian', title_ar: 'مغامرة زوزو', ypp_score: 96, publish_status: 'published_youtube_verified', youtube_url: 'https://youtube.com/shorts/z1', views_count: 100, created_at: '2026-12-08T10:00:00' },
    { id: 'EP-C1', channel_id: 'cars_world', format: 'short', dialect: 'egyptian', title_ar: 'محرك V12 الخارق', ypp_score: 98, publish_status: 'ypp_approved_ready_to_render', youtube_url: '', views_count: 0, created_at: '2026-12-08T11:00:00' },
  ];
  const studioResources = [
    { id: 'RES-ZOZO-HF', label_ar: 'HF ZeroGPU زوزو', provider: 'huggingface', capabilities_json: '["gpu_animation_i2v"]', account_project_scope: 'hf_zozo', assignment_mode: 'dedicated', assigned_channels_json: '["zozo_crew"]', masked_hint: '••••1111', cost_policy: 'free_tier_zero_usd', health_status: 'HEALTHY', enabled: 1 },
    { id: 'RES-CARS-PEX', label_ar: 'Pexels عالم السيارات', provider: 'pexels', capabilities_json: '["stock_video"]', account_project_scope: 'px_cars', assignment_mode: 'dedicated', assigned_channels_json: '["cars_world"]', masked_hint: '••••2222', cost_policy: 'free_tier_zero_usd', health_status: 'HEALTHY', enabled: 1 },
  ];
  const reservations = new Map();
  const queue = new Map();

  return {
    reservations,
    queue,
    async batch() { return []; },
    prepare(sql) {
      const s = String(sql || '');
      const exec = (args = []) => ({
        async run() {
          if (s.includes('INSERT INTO multichannel_resource_reservations')) {
            reservations.set(args[0], {
              id: args[0], channel_id: args[1], resource_type: args[2],
              units_reserved: Number(args[3]), units_consumed: 0, status: 'RESERVED', day_utc: args[4],
            });
          } else if (s.includes('UPDATE multichannel_resource_reservations SET units_consumed = ?, status = \'RECONCILED\'')) {
            const r = reservations.get(args[2]);
            if (r) { r.units_consumed = Number(args[0]); r.status = 'RECONCILED'; }
          } else if (s.includes('UPDATE multichannel_resource_reservations SET units_consumed = 0, status = \'RELEASED\'')) {
            const r = reservations.get(args[1]);
            if (r) { r.units_consumed = 0; r.status = 'RELEASED'; }
          } else if (s.includes('INSERT INTO multichannel_production_queue')) {
            queue.set(args[0], {
              id: args[0], channel_id: args[1], episode_id: args[2], production_engine: args[3],
              stage: args[4], checkpoint_json: args[5], retry_count: 0, pause_reason_ar: args[6], quality_downgraded: 0,
            });
          } else if (s.includes('UPDATE multichannel_production_queue SET stage = \'RENDER_QUEUED\'')) {
            const j = queue.get(args[1]);
            if (j) { j.stage = 'RENDER_QUEUED'; j.retry_count += 1; j.pause_reason_ar = ''; }
          }
          return { success: true };
        },
        async first() {
          if (s.includes('FROM creator_channels WHERE id = ?')) return channels.find((c) => c.id === args[0]) || null;
          if (s.includes('FROM multichannel_resource_reservations WHERE id = ?')) return reservations.get(args[0]) || null;
          if (s.includes('FROM multichannel_production_queue WHERE id = ?')) return queue.get(args[0]) || null;
          return null;
        },
        async all() {
          if (s.includes('FROM creator_channels')) return { results: channels };
          if (s.includes('FROM employee_individual_memory')) return { results: empMems.filter((m) => m.channel_id === args[0]) };
          if (s.includes('FROM company_decision_ledger')) return { results: decisions.filter((d) => d.channel_id === args[0]) };
          if (s.includes('FROM creator_episodes')) return { results: episodes.filter((e) => e.channel_id === args[0]) };
          if (s.includes('FROM studio_resources')) return { results: studioResources };
          if (s.includes('FROM multichannel_resource_reservations')) {
            const rType = args[0];
            const day = args[1];
            const byCh = new Map();
            for (const r of reservations.values()) {
              if (r.resource_type === rType && r.day_utc === day && (r.status === 'RESERVED' || r.status === 'RECONCILED')) {
                const v = r.status === 'RESERVED' ? r.units_reserved : r.units_consumed;
                byCh.set(r.channel_id, (byCh.get(r.channel_id) || 0) + v);
              }
            }
            return { results: [...byCh.entries()].map(([channel_id, total_used]) => ({ channel_id, total_used })) };
          }
          if (s.includes('FROM multichannel_production_queue') && s.includes('PAUSED_QUOTA')) {
            const list = [...queue.values()].filter((j) => j.stage === 'PAUSED_QUOTA' || j.stage === 'FAILED_RECOVERABLE');
            return { results: args.length ? list.filter((j) => j.channel_id === args[0]) : list };
          }
          if (s.includes('FROM multichannel_production_queue')) {
            return { results: [...queue.values()].filter((j) => j.channel_id === args[0]) };
          }
          return { results: [] };
        },
      });
      return {
        async run() { return { success: true }; },
        async all() { return exec([]).all(); },
        bind(...args) { return exec(args); },
      };
    },
  };
}

test('Phase 5 Isolation: reuses exact 15 employees, strictly isolates channel_id context & blocks contamination', async () => {
  assert.equal(CREATOR_AGENTS_10.length, 15, 'Must never duplicate employees');
  const db = createMultiChannelDb();

  const zozoEnv = await loadChannelContextEnvelope(db, 'zozo_crew');
  const carsEnv = await loadChannelContextEnvelope(db, 'cars_world');

  assert.equal(zozoEnv.employee_roster_count, 15);
  assert.equal(carsEnv.employee_roster_count, 15);
  assert.equal(zozoEnv.individual_employee_memories[0].lesson_ar, 'درس زوزو الخاص فقط');
  assert.equal(carsEnv.individual_employee_memories[0].lesson_ar, 'درس عالم السيارات الخاص فقط');
  assert.deepEqual(zozoEnv.assigned_resources.map((r) => r.id), ['RES-ZOZO-HF']);
  assert.deepEqual(carsEnv.assigned_resources.map((r) => r.id), ['RES-CARS-PEX']);

  // Runtime guard MUST block foreign row or foreign dedicated credential
  assert.throws(
    () => assertZeroCrossChannelContamination({ channel_id: 'zozo_crew', decisions: [{ id: 'D', channel_id: 'cars_world' }] }),
    /CROSS_CHANNEL_CONTAMINATION_BLOCKED/,
  );
  assert.throws(
    () => assertZeroCrossChannelContamination({
      channel_id: 'cars_world',
      assigned_resources: [{ id: 'RES-ZOZO-HF', assignment_mode: 'dedicated', assigned_channels: ['zozo_crew'] }],
    }),
    /CROSS_CHANNEL_CONTAMINATION_BLOCKED/,
  );
});

test('Phase 5 AGT-01 Central Resource Orchestrator: atomic reserve/reconcile/release, protects Zozo floor, pauses other channel & recovers from checkpoint', async () => {
  const db = createMultiChannelDb();

  // cars_world asks for 100s of ZeroGPU -> pool cap is 300s, Zozo protected floor is 240s, so non-Zozo headroom is ONLY 60s!
  const blockedCars = await reserveChannelResourceAtomic(db, {
    channelId: 'cars_world',
    resourceType: 'gpu_zerogpu',
    unitsRequested: 100,
    episodeId: 'EP-C1',
    productionEngine: 'engine_b_stock_footage',
  });
  assert.equal(blockedCars.granted, false);
  assert.equal(blockedCars.status, 'PAUSED_QUOTA');
  assert.equal(blockedCars.continue_research_and_planning, true, 'Research & planning must continue during outage');
  assert.equal(blockedCars.quality_downgraded, false, 'Must NEVER silently downgrade required animation quality');

  // Meanwhile, Zozo STILL has its full protected 206s available!
  const zozoResv = await reserveChannelResourceAtomic(db, {
    channelId: 'zozo_crew',
    resourceType: 'gpu_zerogpu',
    unitsRequested: 206,
    purposeAr: '2 Shorts × 5 scenes',
  });
  assert.equal(zozoResv.granted, true);
  assert.ok(zozoResv.reservation_id.startsWith('RESV-'));

  // Reconcile actual consumption (190s) idempotently
  const rec1 = await reconcileChannelResourceReservation(db, { reservationId: zozoResv.reservation_id, actualUnitsConsumed: 190 });
  assert.equal(rec1.released_delta, 16);
  const rec2 = await reconcileChannelResourceReservation(db, { reservationId: zozoResv.reservation_id, actualUnitsConsumed: 190 });
  assert.equal(rec2.idempotent, true);

  // Release test
  const stockResv = await reserveChannelResourceAtomic(db, { channelId: 'cars_world', resourceType: 'stock_api', unitsRequested: 10 });
  assert.equal(stockResv.granted, true);
  const rel = await releaseChannelResourceReservation(db, { reservationId: stockResv.reservation_id });
  assert.equal(rel.status, 'RELEASED');

  // Recover paused checkpointed job for cars_world automatically
  const recovered = await recoverPausedChannelJobs(db, { channelId: 'cars_world' });
  assert.equal(recovered.recovered_count, 1);
  assert.equal(recovered.recovered[0].new_stage, 'RENDER_QUEUED');
  assert.equal(recovered.recovered[0].resumed_from_checkpoint.research_and_planning_active, true);
});

test('Phase 5 Tarek Multi-Channel Routing, Daily Executive Report & Auth Guard (401)', async () => {
  const db = createMultiChannelDb();
  assert.equal(await resolveChannelFromFounderMessage(db, 'إيه أخبار قناة عالم السيارات النهاردة؟'), 'cars_world');
  assert.equal(await resolveChannelFromFounderMessage(db, 'حالة رحلة الإيمان'), 'faith_journey');
  assert.equal(await resolveChannelFromFounderMessage(db, 'تقرير عائلة زوزو'), 'zozo_crew');

  const rep = await generateMultiChannelDailyFounderReport({ DB: db }, { sendTelegram: false });
  assert.equal(rep.ok, true);
  assert.equal(rep.employee_count_preserved, 15);
  assert.equal(rep.channels_reported, 3);
  assert.ok(rep.report_text_ar.includes('عائلة زوزو'));
  assert.ok(rep.report_text_ar.includes('عالم السيارات'));
  assert.ok(rep.report_text_ar.includes('رحلة الإيمان'));
  assert.ok(rep.report_text_ar.includes('$0.00'));

  const unauth = await mcOpsHandler({ request: new Request('https://p2media.test/api/multichannel-ops'), env: { DB: db, STUDIO_BRIDGE_KEY: 'secret-token' } });
  assert.equal(unauth.status, 401);
  assert.ok(CENTRAL_PROVIDER_POOLS.gpu_zerogpu.zozo_reserved_floor >= 200);
});
