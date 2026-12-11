import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DYNAMIC_PUBLISHING_CONSTANTS,
  assertDynamicPublishingAuthorized,
  evaluateAndTriggerEventDrivenProduction,
  computeDynamicPublishingScheduleAndFrequency,
  rescheduleUnpublishedEpisodeAutonomously,
  authorizeAutonomousPublishExecution,
} from '../functions/_omega-live-orchestrator.js';

function createDynamicPubTestDb({
  operatingMode = 'LIVE_ADAPTIVE',
  canaryValidated = 1,
  canaryStartedIso = '2026-12-08T09:00:00.000Z', // > 24h ago
  killSwitchActive = 0,
  autoProtectionActive = 0,
} = {}) {
  const store = {
    control: { id: 'global', omega_enabled: 1, kill_switch_active: killSwitchActive, kill_epoch: 0 },
    activation: {
      id: 'global',
      operating_mode: operatingMode,
      canary_channel_id: 'tamanina_space',
      canary_episode_id: 'EP-8B0E3E14',
      canary_started_at: canaryStartedIso,
      canary_validated: canaryValidated,
      observation_window_hours: 24,
      founder_approval_ref: 'FOUNDER-LIVE-ADAPTIVE-OK',
      p0_blockers_cleared: 1,
      auto_protection_active: autoProtectionActive,
    },
    channels: new Map([
      ['tamanina_space', { id: 'tamanina_space', name: 'مساحة طمأنينة', auto_pilot_enabled: 1, youtube_channel_id: 'UC_TAMANINA_VERIFIED' }],
      ['zozo_crew', { id: 'zozo_crew', name: 'عائلة زوزو', auto_pilot_enabled: 0, youtube_channel_id: 'UC_ZOZO_PAUSED' }],
    ]),
    episodes: new Map([
      ['EP-UNPUB-1', { id: 'EP-UNPUB-1', channel_id: 'tamanina_space', publish_status: 'ypp_approved_ready_to_render', script_json: JSON.stringify({ recommended_publish_time_cairo: '18:30' }) }],
      ['EP-PUB-DONE', { id: 'EP-PUB-DONE', channel_id: 'tamanina_space', publish_status: 'published_youtube_verified', script_json: JSON.stringify({ recommended_publish_time_cairo: '18:30' }) }],
    ]),
    policies: new Map(),
    decisions: [],
    traces: [],
    events: [],
    incidents: [],
    evidence: [],
    audit: [],
  };

  return {
    store,
    setKillSwitch(v) { store.control.kill_switch_active = v ? 1 : 0; },
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_activation_state')) return { ...store.activation };
          if (q.includes('FROM creator_channels WHERE id = ?')) return store.channels.get(a[0]) || null;
          if (q.includes('FROM creator_episodes WHERE id = ?')) return store.episodes.get(a[0]) || null;
          if (q.includes('FROM omega_channel_publish_policies WHERE channel_id = ?')) return store.policies.get(a[0]) || null;
          if (q.includes('FROM omega_dynamic_publish_decisions WHERE idempotency_key = ?')) {
            return store.decisions.find((d) => d.idempotency_key === a[0]) || null;
          }
          if (q.includes("COUNT(*) AS cnt FROM omega_external_reconciliation")) return { cnt: 0 };
          return null;
        },
        async all() { return { results: [] }; },
        async run() {
          if (q.startsWith('INSERT INTO omega_channel_publish_policies')) {
            store.policies.set(a[0], {
              channel_id: a[0], current_dynamic_frequency: a[1], daily_publish_limit: a[2],
              min_daily_frequency: 1, max_daily_frequency: 4, additional_spend_usd_max: 0, require_ypp_min_score: 80,
            });
          } else if (q.startsWith('INSERT INTO omega_dynamic_publish_decisions')) {
            store.decisions.push({
              id: a[0], channel_id: a[1], episode_id: a[2], decision_kind: a[3], operating_mode: a[4],
              idempotency_key: a[8], verdict: a[14], block_code: a[15], explanation_ar: a[16],
            });
          } else if (q.startsWith('UPDATE creator_episodes SET script_json = ?')) {
            const ep = store.episodes.get(a[2]);
            if (ep) ep.script_json = a[0];
          } else if (q.startsWith('INSERT INTO omega_activation_state')) {
            store.activation.operating_mode = 'LEGACY';
            store.activation.auto_protection_active = 1;
          } else if (q.startsWith('INSERT INTO omega_execution_traces')) {
            store.traces.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_events')) {
            store.events.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_protection_incidents')) {
            store.incidents.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_evidence_ledger')) {
            store.evidence.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_audit_logs')) {
            store.audit.push({ raw: a });
          }
          return { success: true };
        },
      });
      return {
        bind(...args) { return makeRunner(args); },
        first() { return makeRunner([]).first(); },
        all() { return makeRunner([]).all(); },
        run() { return makeRunner([]).run(); },
      };
    },
  };
}

test('DynPub #1: Strictly blocks LEGACY, SHADOW, LIVE_CANARY (never expands canary!), paused channels & emergency stop', async () => {
  assert.equal(DYNAMIC_PUBLISHING_CONSTANTS.REQUIRED_OPERATING_MODE, 'LIVE_ADAPTIVE');
  assert.equal(DYNAMIC_PUBLISHING_CONSTANTS.EXPANDS_LIVE_CANARY, false);
  assert.equal(DYNAMIC_PUBLISHING_CONSTANTS.ADDITIONAL_SPEND_USD_MAX, 0);

  // Blocked in LIVE_CANARY (does NOT expand current LIVE_CANARY authorization!)
  const dbCanary = createDynamicPubTestDb({ operatingMode: 'LIVE_CANARY' });
  const rCanary = await assertDynamicPublishingAuthorized(dbCanary, {}, { channelId: 'tamanina_space' });
  assert.equal(rCanary.authorized, false);
  assert.equal(rCanary.code, 'LIVE_ADAPTIVE_AUTHORIZATION_REQUIRED');

  // Blocked on paused channel zozo_crew even in LIVE_ADAPTIVE!
  const dbAdapt = createDynamicPubTestDb({ operatingMode: 'LIVE_ADAPTIVE' });
  const rZozo = await assertDynamicPublishingAuthorized(dbAdapt, {}, { channelId: 'zozo_crew' });
  assert.equal(rZozo.authorized, false);
  assert.equal(rZozo.code, 'PAUSED_CHANNEL_FORBIDDEN');

  // Blocked when emergency kill switch active
  dbAdapt.setKillSwitch(true);
  const rKill = await assertDynamicPublishingAuthorized(dbAdapt, {}, { channelId: 'tamanina_space' });
  assert.equal(rKill.authorized, false);
  assert.equal(rKill.code, 'EMERGENCY_STOP_OR_AUTO_PROTECTION_ACTIVE');
});

test('DynPub #2: Event-driven production outside scheduled meetings enforces daily limit, dedup, $0 spend & idempotency', async () => {
  const db = createDynamicPubTestDb({ operatingMode: 'LIVE_ADAPTIVE' });

  // Blocks duplicate content semantically
  const dup = await evaluateAndTriggerEventDrivenProduction(db, {}, {
    channelId: 'tamanina_space',
    opportunityTitleAr: 'ليه بتحس إن ذنبك أكبر من مغفرة ربنا بالليل؟',
    evidenceIds: ['EVD-TREND-1'],
    recentTitles: ['ليه بتحس إن ذنبك أكبر من مغفرة ربنا بالليل؟'],
    todayProducedCount: 0,
    spareResourceBudgetUnits: 5,
  });
  assert.equal(dup.blocked, true);
  assert.equal(dup.code, 'DUPLICATE_CONTENT_PREVENTED');

  // Blocks when daily publish limit reached
  const cap = await evaluateAndTriggerEventDrivenProduction(db, {}, {
    channelId: 'tamanina_space',
    opportunityTitleAr: 'فرصة جديدة تماماً عن السكينة في الفجر',
    evidenceIds: ['EVD-TREND-2'],
    todayProducedCount: 2, // default limit = 2
    spareResourceBudgetUnits: 5,
  });
  assert.equal(cap.blocked, true);
  assert.equal(cap.code, 'CHANNEL_DAILY_PUBLISH_LIMIT_REACHED');

  // Blocks any > $0 spend
  const spend = await evaluateAndTriggerEventDrivenProduction(db, {}, {
    channelId: 'tamanina_space',
    opportunityTitleAr: 'فرصة جديدة تماماً عن السكينة في الفجر',
    evidenceIds: ['EVD-TREND-2'],
    todayProducedCount: 0,
    spareResourceBudgetUnits: 5,
    estimatedCostUsd: 0.5,
  });
  assert.equal(spend.blocked, true);
  assert.equal(spend.code, 'ZERO_ADDITIONAL_SPENDING_VIOLATION');

  // Succeeds outside scheduled meetings & idempotently prevents duplicate re-trigger!
  const ok1 = await evaluateAndTriggerEventDrivenProduction(db, {}, {
    channelId: 'tamanina_space',
    initiatedByAgentId: 'AGT-01',
    opportunityTitleAr: 'فرصة وقتية عن السكينة قبل الفجر في الشتاء',
    evidenceIds: ['EVD-TREND-99'],
    recentTitles: ['عنوان قديم مختلف تماماً'],
    todayProducedCount: 1,
    spareResourceBudgetUnits: 4,
    idempotencyKey: 'EVD-KEY-1',
  });
  assert.equal(ok1.ok, true);
  assert.equal(ok1.outside_scheduled_meeting, true);
  assert.equal(ok1.scheduled_meetings_blocking, false);
  assert.ok(ok1.explanation_ar.length > 20);

  const replay = await evaluateAndTriggerEventDrivenProduction(db, {}, {
    channelId: 'tamanina_space',
    opportunityTitleAr: 'فرصة وقتية عن السكينة قبل الفجر في الشتاء',
    evidenceIds: ['EVD-TREND-99'],
    todayProducedCount: 1,
    spareResourceBudgetUnits: 4,
    idempotencyKey: 'EVD-KEY-1',
  });
  assert.equal(replay.idempotent_replay, true);
});

test('DynPub #3: Analytics-driven optimal time, dynamic frequency adjustment & justified rescheduling of unpublished content', async () => {
  const db = createDynamicPubTestDb({ operatingMode: 'LIVE_ADAPTIVE' });

  // Insufficient sample (< 3) keeps baseline honestly
  const small = await computeDynamicPublishingScheduleAndFrequency(db, {}, {
    channelId: 'tamanina_space',
    verifiedPerformanceSamples: [{ publish_hour_cairo: '22:00', avg_pct_viewed: 75, ctr_percent: 4.1 }],
    spareResourceBudgetUnits: 5,
  });
  assert.equal(small.adjusted, false);
  assert.equal(small.verdict, 'DEFERRED_INSUFFICIENT_DATA');

  // Verified strong performance (n=3) scales frequency 2 -> 3 & ranks 22:30 optimal!
  const strong = await computeDynamicPublishingScheduleAndFrequency(db, {}, {
    channelId: 'tamanina_space',
    verifiedPerformanceSamples: [
      { publish_hour_cairo: '22:30', avg_pct_viewed: 74, ctr_percent: 4.5, evidence_id: 'E1' },
      { publish_hour_cairo: '22:30', avg_pct_viewed: 70, ctr_percent: 4.1, evidence_id: 'E2' },
      { publish_hour_cairo: '18:30', avg_pct_viewed: 66, ctr_percent: 3.2, evidence_id: 'E3' },
    ],
    spareResourceBudgetUnits: 5,
  });
  assert.equal(strong.ok, true);
  assert.equal(strong.adjusted, true);
  assert.equal(strong.recommended_frequency, 3);
  assert.equal(strong.optimal_hours_cairo[0].hour_cairo, '22:30');

  // Rescheduling unpublished episode succeeds; rescheduling already-published episode is BLOCKED!
  const reschedOk = await rescheduleUnpublishedEpisodeAutonomously(db, {}, {
    channelId: 'tamanina_space',
    episodeId: 'EP-UNPUB-1',
    newPublishTimeCairo: '22:30',
    justificationAr: 'بيانات الجمهور تثبت تفوق 22:30 بنسبة احتفاظ 72% وCTR 4.3%.',
    evidenceIds: ['E1', 'E2'],
  });
  assert.equal(reschedOk.ok, true);
  assert.equal(reschedOk.new_publish_time_cairo, '22:30');

  const reschedPub = await rescheduleUnpublishedEpisodeAutonomously(db, {}, {
    channelId: 'tamanina_space',
    episodeId: 'EP-PUB-DONE',
    newPublishTimeCairo: '22:30',
    justificationAr: 'محاولة غير مسموحة',
    evidenceIds: ['E1'],
  });
  assert.equal(reschedPub.blocked, true);
  assert.equal(reschedPub.code, 'ALREADY_PUBLISHED_CANNOT_RESCHEDULE');
});

test('DynPub #4: Policy-bounded autonomous publish without individual approval enforces all guards & identity fallback', async () => {
  const db = createDynamicPubTestDb({ operatingMode: 'LIVE_ADAPTIVE' });

  // Fails copyright check -> blocked
  const noCopy = await authorizeAutonomousPublishExecution(db, {}, {
    channelId: 'tamanina_space', episodeId: 'EP-UNPUB-1',
    targetYouTubeChannelId: 'UC_TAMANINA_VERIFIED',
    qaPassed: true, yppScore: 100, copyrightCleared: false,
    todayPublishedCount: 0, spareResourceBudgetUnits: 3,
  });
  assert.equal(noCopy.authorized, false);
  assert.equal(noCopy.code, 'COPYRIGHT_CHECK_FAILED');

  // Passes all 8 guards -> authorized without individual founder approval & idempotent!
  const pubOk = await authorizeAutonomousPublishExecution(db, {}, {
    channelId: 'tamanina_space', episodeId: 'EP-UNPUB-1',
    targetYouTubeChannelId: 'UC_TAMANINA_VERIFIED',
    qaPassed: true, yppScore: 100, copyrightCleared: true,
    todayPublishedCount: 0, spareResourceBudgetUnits: 3,
    idempotencyKey: 'PUB-IDEMP-1', evidenceIds: ['EVD-QA-1'],
  });
  assert.equal(pubOk.authorized, true);
  assert.equal(pubOk.individual_founder_approval_required, false);
  assert.ok(pubOk.explanation_ar.includes('LIVE_ADAPTIVE'));

  const pubDup = await authorizeAutonomousPublishExecution(db, {}, {
    channelId: 'tamanina_space', episodeId: 'EP-UNPUB-1',
    targetYouTubeChannelId: 'UC_TAMANINA_VERIFIED',
    qaPassed: true, yppScore: 100, copyrightCleared: true,
    todayPublishedCount: 0, spareResourceBudgetUnits: 3,
    idempotencyKey: 'PUB-IDEMP-1',
  });
  assert.equal(pubDup.idempotent_duplicate_prevented, true);

  // Wrong channel identity triggers automatic non-destructive fallback to LEGACY!
  const badCh = await authorizeAutonomousPublishExecution(db, {}, {
    channelId: 'tamanina_space', episodeId: 'EP-UNPUB-1',
    targetYouTubeChannelId: 'UC_WRONG_CHANNEL_999',
    qaPassed: true, yppScore: 100, copyrightCleared: true,
    todayPublishedCount: 0, spareResourceBudgetUnits: 3,
  });
  assert.equal(badCh.authorized, false);
  assert.equal(badCh.code, 'CHANNEL_IDENTITY_VERIFICATION_FAILED');
  assert.equal(db.store.activation.operating_mode, 'LEGACY');
});

test('Executive production and publishing decisions require actual numeric zero cost', async () => {
  const db = createDynamicPubTestDb({ operatingMode: 'LIVE_ADAPTIVE' });
  for (const estimatedCostUsd of [-0.01, NaN, Infinity, null, false, '', '0', 'unknown']) {
    const production = await evaluateAndTriggerEventDrivenProduction(db, {}, {
      channelId: 'tamanina_space', opportunityTitleAr: 'فرصة جديدة قيد التحقق',
      evidenceIds: ['EVD-OPS'], todayProducedCount: 0, spareResourceBudgetUnits: 3, estimatedCostUsd,
    });
    assert.equal(production.code, 'ZERO_ADDITIONAL_SPENDING_VIOLATION');
    const publication = await authorizeAutonomousPublishExecution(db, {}, {
      channelId: 'tamanina_space', episodeId: 'EP-UNPUB-1', targetYouTubeChannelId: 'UC_TAMANINA_VERIFIED',
      qaPassed: true, yppScore: 100, copyrightCleared: true, todayPublishedCount: 0,
      spareResourceBudgetUnits: 3, estimatedCostUsd,
    });
    assert.equal(publication.authorized, false);
    assert.equal(publication.code, 'ZERO_ADDITIONAL_SPENDING_VIOLATION');
  }
});
