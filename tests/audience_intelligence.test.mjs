import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEARNING_WINDOWS_HOURS,
  SALMA_COMPARISON_DIMENSIONS,
  buildScheduledPublishAtIso,
  computeImpressionWeightedCtr,
  computeOptimalPublishSchedule,
  getOrUpdatePortfolioStrategy,
  importYouTubeStudioCsv,
  normalizeCtrPercent,
  parseCsvRows,
  runSalmaAudienceLearningEngine,
  syncYouTubeReportingJobsAndReports,
} from '../functions/_audience-intelligence.js';

function createMockD1() {
  const state = {
    downloads: new Set(),
    reachRows: [],
    shortsRows: [],
    episodes: [],
    publishObservations: [],
    findings: [],
    memories: [],
    portfolio: { channel_id: 'zozo_crew', proven_pct: 60, variation_pct: 30, experimental_pct: 10 },
    csvImports: [],
  };
  const db = {
    _state: state,
    batch: async () => [],
    prepare: (sql) => ({
      bind: (...args) => ({
        run: async () => {
          if (sql.includes('INSERT INTO yt_reach_daily_metrics')) {
            state.reachRows.push({
              report_date: args[2],
              video_id: args[3],
              traffic_source_type: args[4],
              video_thumbnail_impressions: args[8],
              video_thumbnail_impressions_ctr: args[9],
              report_type_id: args[10],
            });
          } else if (sql.includes('INSERT OR IGNORE INTO yt_reporting_downloads')) {
            state.downloads.add(args[0]);
          } else if (sql.includes('INSERT INTO yt_studio_csv_imports')) {
            state.csvImports.push({
              video_id: args[2],
              shown_in_feed: args[4],
              stayed_to_watch_pct: args[5],
              swiped_away_pct: args[6],
              impressions: args[7],
              ctr_pct: args[8],
            });
          } else if (sql.includes('INSERT INTO salma_learning_findings')) {
            state.findings.push({
              target_agent_id: args[2],
              dimension_key: args[3],
              sample_size: args[4],
              min_sample_met: args[5],
              confidence_level: args[6],
              correlation_vs_causation_note: args[7],
              finding_ar: args[8],
              actionable_recommendation_ar: args[9],
            });
          } else if (sql.includes('INSERT INTO creator_agent_memory')) {
            state.memories.push({ title_ar: args[4], lesson_ar: args[5] });
          } else if (sql.includes('INSERT INTO content_portfolio_strategy')) {
            state.portfolio = { channel_id: args[0], proven_pct: args[1], variation_pct: args[2], experimental_pct: args[3], rationale_ar: args[4] };
          }
          return { success: true };
        },
        first: async () => {
          if (sql.includes('FROM yt_reporting_downloads')) {
            return state.downloads.has(args[0]) ? { report_id: args[0] } : null;
          }
          if (sql.includes('FROM content_portfolio_strategy')) {
            return state.portfolio;
          }
          return null;
        },
        all: async () => {
          if (sql.includes('FROM yt_reach_daily_metrics')) {
            return { results: state.reachRows.filter((r) => r.report_type_id === 'channel_reach_basic_a1') };
          }
          if (sql.includes('FROM yt_shorts_intelligence')) {
            return { results: state.shortsRows };
          }
          if (sql.includes('FROM omega_evidence_ledger')) {
            return { results: state.publishObservations.filter(r => r.channel_id === args[0]) };
          }
          if (sql.includes('FROM creator_episodes')) {
            return { results: state.episodes };
          }
          return { results: [] };
        },
      }),
      run: async () => ({ success: true }),
    }),
  };
  return db;
}

test('Audience Intel #1: Impression-weighted CTR math never represents missing CTR as 0', () => {
  // Missing / empty -> null + PENDING_DATA (NEVER 0!)
  const empty = computeImpressionWeightedCtr([]);
  assert.equal(empty.impression_weighted_ctr_pct, null);
  assert.equal(empty.total_impressions, null);
  assert.equal(empty.status, 'PENDING_DATA');

  const missingCtr = computeImpressionWeightedCtr([
    { video_thumbnail_impressions: 500, video_thumbnail_impressions_ctr: null },
    { video_thumbnail_impressions: 0, video_thumbnail_impressions_ctr: 5.0 },
  ]);
  assert.equal(missingCtr.impression_weighted_ctr_pct, null);
  assert.equal(missingCtr.status, 'PENDING_DATA');

  // Weighted average: (1000*8.0 + 100*2.0) / 1100 = 7.45% (NOT unweighted 5.0%!)
  const weighted = computeImpressionWeightedCtr([
    { video_thumbnail_impressions: 1000, video_thumbnail_impressions_ctr: 8.0 },
    { video_thumbnail_impressions: 100, video_thumbnail_impressions_ctr: 2.0 },
  ]);
  assert.equal(weighted.total_impressions, 1100);
  assert.equal(weighted.impression_weighted_ctr_pct, 7.45);
  assert.equal(weighted.status, 'COMPUTED_LIVE');

  assert.equal(normalizeCtrPercent('0.054', { fromReportingRatio: true }), 5.4);
  assert.equal(normalizeCtrPercent('', { fromReportingRatio: true }), null);
});

test('Audience Intel #2: Reporting API v1 handles both reach jobs, PENDING_DATA, CSV ingestion, and deduplication', async () => {
  const db = createMockD1();
  const origFetch = globalThis.fetch;
  let createdTypes = [];
  let reportCsvReturned = false;

  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-live' }), { status: 200 });
    }
    if (u.includes('/v1/reportTypes')) {
      return new Response(JSON.stringify({
        reportTypes: [
          { id: 'channel_reach_basic_a1', name: 'Reach basic' },
          { id: 'channel_reach_combined_a1', name: 'Reach combined' },
        ],
      }), { status: 200 });
    }
    if (u.includes('/v1/jobs') && !u.includes('/reports') && opts.method !== 'POST') {
      return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
    }
    if (u.includes('/v1/jobs') && opts.method === 'POST') {
      const b = JSON.parse(opts.body);
      createdTypes.push(b.reportTypeId);
      return new Response(JSON.stringify({ id: `job-${b.reportTypeId}`, reportTypeId: b.reportTypeId, name: b.name, createTime: '2026-12-08T12:00:00Z' }), { status: 200 });
    }
    if (u.includes('/reports')) {
      if (!reportCsvReturned) {
        return new Response(JSON.stringify({ reports: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({
        reports: [{ id: 'rep-001', startTime: '2026-12-07T00:00:00Z', endTime: '2026-12-08T00:00:00Z', downloadUrl: 'https://youtubereporting.googleapis.com/v1/media/rep-001' }],
      }), { status: 200 });
    }
    if (u.includes('/v1/media/rep-001')) {
      return new Response(
        'date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr\n20261207,UC_ZOZO,cUge9hipQAU,1000,0.062\n20261207,UC_ZOZO,bxNXuTDyXWE,200,\n',
        { status: 200 },
      );
    }
    return new Response('{}', { status: 404 });
  };

  try {
    // Run 1: Google hasn't generated first report yet -> MUST return PENDING_DATA!
    const pendingRes = await syncYouTubeReportingJobsAndReports({
      DB: db, YOUTUBE_CLIENT_ID: 'cid', YOUTUBE_CLIENT_SECRET: 'sec', YOUTUBE_REFRESH_TOKEN: 'rtok',
    }, { channelId: 'zozo_crew' });
    assert.equal(pendingRes.ok, true);
    assert.equal(pendingRes.ctr_ingestion_status, 'PENDING_DATA');
    assert.equal(pendingRes.impression_weighted_summary.impression_weighted_ctr_pct, null);
    assert.deepEqual(createdTypes.sort(), ['channel_reach_basic_a1', 'channel_reach_combined_a1']);

    // Run 2: Google generates CSV -> imports rows, preserves blank CTR as null, computes weighted CTR = 6.2%
    reportCsvReturned = true;
    const liveRes = await syncYouTubeReportingJobsAndReports({
      DB: db, YOUTUBE_CLIENT_ID: 'cid', YOUTUBE_CLIENT_SECRET: 'sec', YOUTUBE_REFRESH_TOKEN: 'rtok',
    }, { channelId: 'zozo_crew' });
    assert.equal(liveRes.ctr_ingestion_status, 'INGESTED_LIVE');
    assert.equal(liveRes.impression_weighted_summary.impression_weighted_ctr_pct, 6.2);
    assert.equal(liveRes.impression_weighted_summary.total_impressions, 1000);
    const blankRow = db._state.reachRows.find((r) => r.video_id === 'bxNXuTDyXWE');
    assert.equal(blankRow.video_thumbnail_impressions_ctr, null);

    // Run 3: Same report_id deduplicated cleanly (0 re-downloads!)
    const dedupRes = await syncYouTubeReportingJobsAndReports({
      DB: db, YOUTUBE_CLIENT_ID: 'cid', YOUTUBE_CLIENT_SECRET: 'sec', YOUTUBE_REFRESH_TOKEN: 'rtok',
    }, { channelId: 'zozo_crew' });
    assert.equal(dedupRes.total_reports_downloaded_now, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Audience Intel #3: Optional YouTube Studio CSV importer preserves missing cells as null without proxy metrics', async () => {
  const db = createMockD1();
  const csv = [
    'Content,Shown in feed,Stayed to watch (%),Swiped away (%),Impressions,Impressions click-through rate (%)',
    'Total,5000,62.5,37.5,1200,5.4',
    'cUge9hipQAU,450,71.2,28.8,180,6.1',
    'bxNXuTDyXWE,1900,58.0,,,',
  ].join('\n');
  const res = await importYouTubeStudioCsv(db, { channelId: 'zozo_crew', csvText: csv, reportDate: '2026-12-08' });
  assert.equal(res.ok, true);
  assert.equal(res.rows_imported, 2);
  assert.equal(db._state.csvImports[0].stayed_to_watch_pct, 71.2);
  assert.equal(db._state.csvImports[1].swiped_away_pct, null);
  assert.equal(db._state.csvImports[1].ctr_pct, null);
});

test('Audience Intel #4: Salma learning engine covers 24h/72h/7d/30d, 11 dimensions, 6 target agents, sample-size gate & 60/30/10 strategy', async () => {
  assert.deepEqual([...LEARNING_WINDOWS_HOURS], [24, 72, 168, 720]);
  assert.equal(SALMA_COMPARISON_DIMENSIONS.length, 11);

  const db = createMockD1();
  // Seed small sample (<3 videos): must NOT write unsupported opinions into institutional memory!
  db._state.shortsRows = [
    { video_id: 'v1', views: 500, avg_view_duration_sec: 21, avg_pct_viewed: 72, traffic_sources_json: '[{"traffic_source_type":"SHORTS","views":480}]', retention_curve_json: '[]' },
  ];
  const smallRes = await runSalmaAudienceLearningEngine(db, { channelId: 'zozo_crew' });
  assert.equal(smallRes.findings_delivered_count, 6);
  assert.deepEqual(smallRes.findings.map((f) => f.target_agent_id).sort(), ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-12', 'AGT-15']);
  assert.equal(smallRes.evidence_backed_memory_updates, 0);
  assert.ok(db._state.findings.every((f) => f.correlation_vs_causation_note.includes('Correlation')));

  // Adaptive 60/30/10 portfolio strategy validates sum == 100
  const defPort = await getOrUpdatePortfolioStrategy(db, { channelId: 'zozo_crew' });
  assert.equal(defPort.proven_pct, 60);
  assert.equal(defPort.variation_pct, 30);
  assert.equal(defPort.experimental_pct, 10);

  const adj = await getOrUpdatePortfolioStrategy(db, { channelId: 'zozo_crew', provenPct: 50, variationPct: 35, experimentalPct: 15, rationaleAr: 'توسيع التنويعات' });
  assert.equal(adj.proven_pct, 50);
  await assert.rejects(() => getOrUpdatePortfolioStrategy(db, { channelId: 'zozo_crew', provenPct: 70, variationPct: 30, experimentalPct: 10 }), /sum to 100/);
});

test('Audience Intel #5: Autonomous publishAt scheduler validates safe future window and Salma optimizes slots once sample >= 3', async () => {
  // Base time: 2026-12-08 16:00 Cairo (14:00 UTC)
  const nowMs = Date.UTC(2026, 11, 8, 14, 0, 0);

  // Future slot 19:30 Cairo -> 17:30 UTC (valid scheduled_publishAt!)
  const okFuture = buildScheduledPublishAtIso('19:30', { baseDateCairo: '2026-12-08', nowMs });
  assert.equal(okFuture.valid, true);
  assert.equal(okFuture.mode, 'scheduled_publishAt');
  assert.equal(okFuture.scheduled_publish_at_utc, '2026-12-08T17:30:00Z');

  // Past or <10m slot 16:05 Cairo without rollToNextDay -> immediate_public (never crashes YouTube API!)
  const tooSoon = buildScheduledPublishAtIso('16:05', { baseDateCairo: '2026-12-08', nowMs });
  assert.equal(tooSoon.valid, false);
  assert.equal(tooSoon.mode, 'immediate_public');
  assert.equal(tooSoon.scheduled_publish_at_utc, null);

  // Full 24-hour employee freedom: Fajr 05:30 or Dhuhr 13:00 picked at 16:00 Cairo rolls cleanly to tomorrow!
  const fajrRoll = buildScheduledPublishAtIso('05:30', { baseDateCairo: '2026-12-08', nowMs, rollToNextDay: true });
  assert.equal(fajrRoll.valid, true);
  assert.equal(fajrRoll.mode, 'scheduled_publishAt');
  assert.equal(fajrRoll.scheduled_publish_at_utc, '2026-12-09T03:30:00Z');
  assert.equal(fajrRoll.scheduled_cairo, '2026-12-09 05:30 EET');

  const dhuhrRoll = buildScheduledPublishAtIso('13:00', { baseDateCairo: '2026-12-08', nowMs, rollToNextDay: true });
  assert.equal(dhuhrRoll.valid, true);
  assert.equal(dhuhrRoll.scheduled_publish_at_utc, '2026-12-09T11:00:00Z');
  assert.equal(dhuhrRoll.scheduled_cairo, '2026-12-09 13:00 EET');

  // Planned and created timestamps are not publication evidence.
  const db = createMockD1();
  const channelId = 'tamanina_space';
  db._state.episodes = Array.from({length:6}, (_, i) => ({
    id:`e${i}`, created_at:'2026-12-03T22:00:00',
    script_json:'{"recommended_publish_time_cairo":"18:30"}', views_count:900,
  }));
  const missing = await computeOptimalPublishSchedule(db, {channelId});
  assert.equal(missing.mode, 'insufficient_measured_evidence');
  assert.equal(missing.recommended_primary_cairo, null);
  assert.equal(missing.recommended_secondary_cairo, null);
  const youtubeChannel = 'UC' + 'A'.repeat(22);
  const samples = Array.from({length:6}, (_, i) => {
    const utcHour = i < 3 ? 17 : 20;
    return {channel_id:channelId, youtube_channel_id:youtubeChannel, metric_value:i < 3 ? 1000 : 600,
      measured_at:`2026-12-04T${utcHour}:00:00Z`, provenance_json:JSON.stringify({
        youtube_channel_id:youtubeChannel, video_id:`Fixture000${i}`, format:'short',
        published_at:`2026-12-03T${utcHour}:00:00Z`,
      })};
  });
  db._state.publishObservations = [...samples.slice(0,5), {...samples[4]}, {...samples[5],channel_id:'other'},
    {...samples[5],youtube_channel_id:'UC'+'B'.repeat(22)}, {...samples[5],measured_at:'2026-12-10T20:00:00Z'}];
  const sparse = await computeOptimalPublishSchedule(db, {channelId});
  assert.equal(sparse.sample_size,5);
  assert.equal(sparse.recommended_primary_cairo,null);
  db._state.publishObservations.push(samples[5]);
  const opt = await computeOptimalPublishSchedule(db, {channelId});
  assert.equal(opt.mode, 'evidence_driven');
  assert.equal(opt.source, 'youtube_public_cumulative_view_snapshot');
  assert.equal(opt.sample_size,6);
  assert.equal(opt.comparison_age_hours,24);
  assert.equal(opt.recommended_primary_cairo, '19:00');
  assert.equal(opt.recommended_secondary_cairo, '22:00');
});
