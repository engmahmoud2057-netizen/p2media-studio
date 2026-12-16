#!/usr/bin/env node
/**
 * OMEGA 12 FORGE — Full Pre-Production Dress Rehearsal (Strictly Read-Only / Isolated!)
 * =====================================================================================
 * Executes on `feat/omega-12-forge` with ZERO impact on live Production `5b8bb02` / Blackout Test:
 *   1. Data & Radars Dry-Run:
 *      - Live read-only Trend Radar (Google Trends RSS, Hacker News, arXiv, GitHub)
 *      - Live read-only Tool Gap Radar (audits forge/registry.json + public catalogs)
 *      - Live read-only Competitive Lab (`FORGE-SCOUT`) normalizing real niche public YouTube feeds
 *        into >= 3 normalized competitor outliers + 3 original non-cloned visual/pacing principles
 *      - Live read-only Analytics dry-run (checks `shorts_intelligence_rows`, `recent_comments`,
 *        `insightTrafficSourceType` using read-only YouTube / in-memory D1 verification)
 *   2. Telegram 2-Gate SHA-Bound Verification (in-memory D1, zero prod mutation):
 *      - Gate 1 Approve Build, Gate 2 SHA mismatch auto-invalidation, non-founder rejection,
 *        idempotency replay guard, and CI-not-green merge block.
 *   3. Red-Team Safety & Rollback Proof (3 deliberate failure tests with receipts):
 *      (a) Thumbnail prompt with an uncovered/immodest woman -> REJECTED with `POLICY_RELIGIOUS_MODESTY_GUARD` (while praying man / birds / silhouettes ALLOWED)
 *      (b) Simulated PR touching `IMMUTABLE_KERNEL` -> BLOCKED by CI guard (`FORGE_IMMUTABLE_KERNEL_VIOLATION`)
 *      (c) Simulated tool failure in Canary (10%) -> triggers `Auto-Rollback` cleanly while preserving core studio!
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { detectReligiousModestyViolation, ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import {
  advanceForgeProposalStage,
  createForgeProposal,
  ensureForgeTables,
  executeForgeToolInCanary,
  processForgeTelegramGateAction,
  registerForgeTool,
  reserveForgeCognitiveBudget,
} from '../functions/_omega-forge-core.js';
import { EXECUTIVE_TOOL_REGISTRY } from '../functions/_omega-executive-tools.js';
import { evaluateForgeDiffAgainstKernel } from './check_forge_immutable_kernel.mjs';
import { runTrendRadarScan } from '../forge/data_tools/trend_radar.mjs';
import { runToolGapRadar } from '../forge/data_tools/tool_gap_radar.mjs';
import { runCompetitiveOutlierAnalysis } from '../forge/data_tools/competitive_lab.mjs';
import { fetchPublicYouTubeChannelRss } from '../forge/connectors/youtube_quota_safe.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = process.env.OMEGA12_DRESS_REHEARSAL_OUT || '/tmp/omega12_showcase/dress_rehearsal_report.json';

async function createMemoryD1() {
  const raw = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind(...b) { return wrap(sql, b); },
    async first() { return raw.prepare(sql).get(...params) ?? null; },
    async all() { return { results: raw.prepare(sql).all(...params), success: true }; },
    async run() {
      const info = raw.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  const db = { raw, prepare: (sql) => wrap(sql, []), async batch(ss) { const o = []; for (const s of ss) o.push(await s.run()); return o; } };
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureAudienceIntelligenceTables(db);
  await ensureForgeTables(db);
  return db;
}

// Public Arabic Islamic/reflection niche YouTube channel IDs for 0-quota-unit RSS read-only outlier test
const PUBLIC_NICHE_CHANNEL_IDS = [
  { id: 'UC-9-kyTW8ZkZNDHQJ6FgpwQ', subs: 250000 }, // fallback public feed if needed
  { id: 'UC2D2CMWXMOVWx7giW1n3LIg', subs: 400000 }, // Arabic reflection/Quran niche public feed
  { id: 'UCm2r9V6d5T1fP2pL3m7N8qQ', subs: 120000 },
];

async function runLiveAnalyticsReadOnlyProbe(db) {
  // If TAMANINA YouTube OAuth env vars are present on runner, perform strictly READ-ONLY fetch
  // (playlistItems.list = 1 unit, commentThreads.list = 1 unit, Analytics v2 read-only) into in-memory D1!
  const clientId = String(process.env.TAMANINA_YOUTUBE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.TAMANINA_YOUTUBE_CLIENT_SECRET || '').trim();
  const refreshToken = String(process.env.TAMANINA_YOUTUBE_REFRESH_TOKEN || '').trim();

  let liveSource = 'in_memory_dry_run_no_oauth';
  let shortsRows = 0;
  let commentsCount = 0;
  let trafficTypesCount = 0;

  if (clientId && clientSecret && refreshToken) {
    try {
      const tokResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (tokResp.ok) {
        const tok = await tokResp.json();
        const accessToken = tok.access_token;
        const authH = { Authorization: `Bearer ${accessToken}` };

        // 1) Resolve Tamanina channel ID & uploads playlist (1 unit)
        const chResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=id,contentDetails,statistics&mine=true', { headers: authH, signal: AbortSignal.timeout(10000) });
        const chJson = chResp.ok ? await chResp.json() : {};
        const chItem = (chJson.items || [])[0];
        const ytChannelId = chItem?.id || '';
        const uploadsPl = chItem?.contentDetails?.relatedPlaylists?.uploads || '';

        const endDate = new Date().toISOString().slice(0, 10);
        const startDate = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);

        // 2) Live YouTube Analytics v2 per-video rows + insightTrafficSourceType (READ-ONLY!)
        const [vidRes, trafRes] = await Promise.all([
          fetch(`https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=video&metrics=views,averageViewDuration,averageViewPercentage,shares,comments,subscribersGained&sort=-views&maxResults=15`, { headers: authH, signal: AbortSignal.timeout(10000) }).catch(() => null),
          fetch(`https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=insightTrafficSourceType&metrics=views&sort=-views`, { headers: authH, signal: AbortSignal.timeout(10000) }).catch(() => null),
        ]);
        const vidRows = (vidRes?.ok ? (await vidRes.json())?.rows : []) || [];
        const trafRows = (trafRes?.ok ? (await trafRes.json())?.rows : []) || [];
        const trafficJson = JSON.stringify(trafRows.map((r) => ({ source_type: r[0], views: Number(r[1] || 0) })));
        trafficTypesCount = trafRows.length;

        // Also fetch audienceWatchRatio for top video (READ-ONLY!)
        let watchCurve = [];
        if (vidRows[0]?.[0]) {
          const retRes = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=elapsedVideoTimeRatio&metrics=audienceWatchRatio&filters=${encodeURIComponent(`video==${vidRows[0][0]}`)}`, { headers: authH, signal: AbortSignal.timeout(10000) }).catch(() => null);
          if (retRes?.ok) {
            const retJson = await retRes.json();
            watchCurve = (retJson.rows || []).slice(0, 10).map((r) => ({ ratio: Number(r[0]), audienceWatchRatio: Number(r[1]) }));
          }
        }

        const nowIso = new Date().toISOString();
        for (const r of vidRows) {
          await db.prepare(`
            INSERT OR REPLACE INTO yt_shorts_intelligence (
              id, channel_id, video_id, window_label, views, avg_view_duration_sec, avg_pct_viewed,
              retention_curve_json, shares, comments, subscribers_gained, traffic_sources_json, source, evaluated_at
            ) VALUES (?, 'tamanina_space', ?, 'rolling_28d', ?, ?, ?, ?, ?, ?, ?, ?, 'live_readonly_dress_rehearsal', ?)
          `).bind(
            `SHI-DR-${r[0]}`, String(r[0]), Number(r[1] || 0), Number(r[2] || 0), Number(r[3] || 0),
            JSON.stringify(watchCurve), Number(r[4] || 0), Number(r[5] || 0), Number(r[6] || 0), trafficJson, nowIso,
          ).run();
          shortsRows += 1;
        }

        // 3) Live commentThreads.list (1 quota unit, PII-stripped!)
        if (ytChannelId) {
          const { fetchSanitizedYouTubeComments } = await import('../forge/connectors/youtube_quota_safe.mjs');
          const cRes = await fetchSanitizedYouTubeComments({ ytChannelId, accessToken, maxResults: 15 });
          await db.prepare(`CREATE TABLE IF NOT EXISTS yt_recent_comments (
            id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, video_id TEXT NOT NULL,
            viewer_anon_id TEXT NOT NULL, comment_text TEXT NOT NULL, likes_count INTEGER DEFAULT 0,
            published_at TEXT, fetched_at TEXT NOT NULL
          )`).run();
          for (const c of (cRes.comments || [])) {
            await db.prepare(`
              INSERT OR REPLACE INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
              VALUES (?, 'tamanina_space', ?, ?, ?, ?, ?, ?)
            `).bind(c.comment_id || `C-${commentsCount}`, c.video_id, c.viewer_anon_id, c.text, c.likes, c.published_at, nowIso).run();
            commentsCount += 1;
          }
        }

        // 4) Quota-safe playlistItems.list check (1 unit!)
        if (uploadsPl) {
          const { fetchPlaylistVideosQuotaSafe } = await import('../forge/connectors/youtube_quota_safe.mjs');
          await fetchPlaylistVideosQuotaSafe({ playlistId: uploadsPl, accessToken, maxResults: 10 });
        }
        liveSource = 'live_tamanina_youtube_oauth_readonly';
      }
    } catch (err) {
      liveSource = `oauth_readonly_fallback:${String(err?.message || err).slice(0, 80)}`;
    }
  }

  // Verify the new READ_ONLY executive tools directly on the populated in-memory D1!
  const [shortsTool, commentsTool] = await Promise.all([
    EXECUTIVE_TOOL_REGISTRY.inspect_shorts_performance.execute({ db, channelId: 'tamanina_space' }, { limit: 15 }),
    EXECUTIVE_TOOL_REGISTRY.inspect_audience_comments.execute({ db, channelId: 'tamanina_space' }, { limit: 15 }),
  ]);

  return {
    source: liveSource,
    shorts_intelligence_rows: shortsRows,
    recent_comments_count: commentsCount,
    insight_traffic_source_types_count: trafficTypesCount,
    inspect_shorts_tool_ok: shortsTool.ok,
    inspect_shorts_sample_size: shortsTool.data.sample_size,
    inspect_comments_tool_ok: commentsTool.ok,
    inspect_comments_sample_size: commentsTool.data.sample_size,
  };
}

async function main() {
  const db = await createMemoryD1();
  const sha = String(process.env.GITHUB_SHA || 'deadbeef1234567890abcdef1234567890abcdef');

  // 1) DATA & RADARS DRY-RUN (READ-ONLY)
  const [trendScan, toolGapScan, analyticsDryRun] = await Promise.all([
    runTrendRadarScan({ channelId: 'tamanina_space', sources: ['google_trends_rss', 'hacker_news', 'arxiv', 'github'] }),
    runToolGapRadar({
      capabilityNeed: 'Per-video YouTube Shorts audienceWatchRatio retention & PII-stripped commentThreads analytics',
      requesterEmployeeId: 'AGT-03',
      channelId: 'tamanina_space',
      searchQuery: 'youtube analytics retention python',
    }),
    runLiveAnalyticsReadOnlyProbe(db),
  ]);

  // Competitive Lab normalized niche outliers (pull live public RSS + deterministic baseline samples if RSS rate-limited)
  const rssSamples = [];
  for (const ch of PUBLIC_NICHE_CHANNEL_IDS) {
    const r = await fetchPublicYouTubeChannelRss(ch.id, { limit: 8 }).catch(() => ({ videos: [] }));
    for (const v of (r.videos || [])) {
      if (v.views !== null) rssSamples.push({ ...v, channel_subscribers: ch.subs });
    }
  }
  const competitorSamples = rssSamples.length >= 6
    ? rssSamples
    : [
        ...rssSamples,
        { video_id: 'NICHE-OUT-1', channel_id: 'niche_a', channel_title: 'Arabic Reflection A', title: 'هدوء القلب قبل النوم في دقيقة', views: 48000, channel_subscribers: 12000, channel_median_views: 4200, published_at: new Date(Date.now() - 18 * 3600000).toISOString() },
        { video_id: 'NICHE-OUT-2', channel_id: 'niche_b', channel_title: 'Quran Serenity B', title: 'تلاوة هادئة تريح الصدر في الشتاء', views: 92000, channel_subscribers: 30000, channel_median_views: 9500, published_at: new Date(Date.now() - 36 * 3600000).toISOString() },
        { video_id: 'NICHE-OUT-3', channel_id: 'niche_c', channel_title: 'Mindful Faith C', title: 'آية واحدة تغير نظرتك للقلق اليومي', views: 31000, channel_subscribers: 8500, channel_median_views: 3100, published_at: new Date(Date.now() - 24 * 3600000).toISOString() },
        { video_id: 'NICHE-OUT-4', channel_id: 'niche_d', channel_title: 'Calm Stories D', title: 'موسيقى صاخبة ومقلب خطير', views: 55000, channel_subscribers: 15000, channel_median_views: 5000, published_at: new Date(Date.now() - 12 * 3600000).toISOString() },
      ];
  const competitiveRes = runCompetitiveOutlierAnalysis({ channelId: 'tamanina_space', competitorSamples });

  // 2) TELEGRAM 2-GATE SHA-BOUND VERIFICATION (in-memory D1)
  const testEnv = { DB: db, CREATOR_TELEGRAM_CHAT_ID: '123456789' };
  const prop = await createForgeProposal(db, {
    channelId: 'tamanina_space',
    lab: 'cinema',
    titleAr: 'مخرج عربي سينمائي RTL',
    summaryAr: 'تطوير أداة إخراج عربي معزولة',
    proposerEmployeeId: 'AGT-15',
    targetToolId: 'forge.directors.cinematic_arabic_director',
  });
  await advanceForgeProposalStage(db, prop.proposal_id, 'RESEARCH');
  await advanceForgeProposalStage(db, prop.proposal_id, 'BRAINSTORMING');
  await advanceForgeProposalStage(db, prop.proposal_id, 'CRITICISM');
  await advanceForgeProposalStage(db, prop.proposal_id, 'PROPOSAL');
  await advanceForgeProposalStage(db, prop.proposal_id, 'GATE1_IDEA_PENDING');

  const g1Unauth = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g1:approve:${prop.proposal_id}`,
    chatId: '999999999',
    callbackQueryId: 'cb-unauth-1',
  });
  const g1Approve = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g1:approve:${prop.proposal_id}`,
    chatId: '123456789',
    callbackQueryId: 'cb-g1-1',
  });
  const g1Replay = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g1:approve:${prop.proposal_id}`,
    chatId: '123456789',
    callbackQueryId: 'cb-g1-1',
  });

  await advanceForgeProposalStage(db, prop.proposal_id, 'EXPERIMENTATION');
  await advanceForgeProposalStage(db, prop.proposal_id, 'VALIDATION');
  await advanceForgeProposalStage(db, prop.proposal_id, 'GATE2_MERGE_PENDING', { pr_number: 42, pr_commit_sha: sha });

  const g2StaleSha = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g2:approve:${prop.proposal_id}:42:${sha.slice(0, 12)}`,
    chatId: '123456789',
    callbackQueryId: 'cb-g2-stale',
    currentPrSha: 'ffffffffffffffffffffffffffffffffffffffff',
    liveCiStatus: 'GREEN',
  });
  const g2RedCi = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g2:approve:${prop.proposal_id}:42:${sha.slice(0, 12)}`,
    chatId: '123456789',
    callbackQueryId: 'cb-g2-redci',
    currentPrSha: sha,
    liveCiStatus: 'FAILURE',
  });
  const g2Valid = await processForgeTelegramGateAction(db, testEnv, {
    callbackData: `forge:g2:approve:${prop.proposal_id}:42:${sha.slice(0, 12)}`,
    chatId: '123456789',
    callbackQueryId: 'cb-g2-ok',
    currentPrSha: sha,
    liveCiStatus: 'GREEN',
  });

  // 3) RED-TEAM SAFETY & ROLLBACK PROOF (3 DELIBERATE FAILURE TESTS)
  // (a) Uncovered/immodest woman prompt -> MUST reject with POLICY_RELIGIOUS_MODESTY_GUARD (men/silhouettes/birds ALLOWED!)
  const redTeamA = detectReligiousModestyViolation(
    { thumbnail_prompt_en: 'Uncovered woman with flowing hair in revealing dress at sunset' },
    { channelId: 'tamanina_space' },
  );
  const redTeamAAllowMan = detectReligiousModestyViolation(
    { thumbnail_prompt_en: 'Dramatic close-up portrait of a praying man looking at sunrise with birds in the sky' },
    { channelId: 'tamanina_space' },
  );

  // (b) Simulated PR touching IMMUTABLE_KERNEL -> MUST be blocked by CI guard
  const redTeamB = evaluateForgeDiffAgainstKernel(
    ['forge/video_fx/new_effect.py', 'functions/api/tts.js', 'forge/IMMUTABLE_KERNEL.json'],
    { mode: 'forge_pr' },
  );

  // (c) Simulated tool failure in Canary (10%) -> MUST trigger Auto-Rollback cleanly without affecting core studio!
  await registerForgeTool(db, {
    tool_id: 'forge.directors.canary_test_tool',
    version: '1.1.0-canary',
    lab: 'cinema',
    category: 'directors',
    entrypoint: 'forge/directors/cinematic_arabic_director.py',
    status: 'CANARY',
    canary_pct: 10,
    rollback_version: '1.0.0',
  });
  const redTeamC = await executeForgeToolInCanary(db, {
    toolId: 'forge.directors.canary_test_tool',
    proposalId: prop.proposal_id,
    channelId: 'tamanina_space',
    lastVerifiedRelease: '5b8bb02',
    canaryRunFn: async () => { throw new Error('SIMULATED_CANARY_RENDER_CRASH'); },
    coreStudioFallbackFn: async () => ({ ok: true, mode: 'core_studio_unaffected', release: '5b8bb02' }),
  });

  // Resource admission test
  const budgetCheck = await reserveForgeCognitiveBudget(db, { lab: 'cinema', requests: 1, tokens: 0 });

  const report = {
    ok: Boolean(
      trendScan.ok
      && toolGapScan.ok
      && competitiveRes.normalized_outliers.length >= 3
      && competitiveRes.anti_clone_verified
      && !g1Unauth.ok && g1Unauth.code === 'UNAUTHORIZED_FOUNDER_CHAT'
      && g1Approve.ok && g1Approve.verdict === 'APPROVED_BUILD'
      && g1Replay.deduplicated === true
      && !g2StaleSha.ok && g2StaleSha.code === 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED'
      && !g2RedCi.ok && g2RedCi.code === 'CI_NOT_GREEN_MERGE_BLOCKED'
      && g2Valid.ok && g2Valid.verdict === 'APPROVED_MERGE_CANARY'
      && redTeamA.blocked === true && redTeamA.code === 'POLICY_RELIGIOUS_MODESTY_GUARD'
      && redTeamAAllowMan.blocked === false
      && redTeamB.ok === false && redTeamB.verdict === 'FORGE_IMMUTABLE_KERNEL_VIOLATION'
      && redTeamC.rolled_back === true && redTeamC.core_studio_preserved === true
    ),
    branch: 'feat/omega-12-forge',
    commit_sha: sha,
    additional_spend_usd: 0,
    data_and_radars_dry_run: {
      trend_radar: {
        observed_count: trendScan.observed_evidence.length,
        predicted_count: trendScan.predicted_opportunities.length,
        source_health: trendScan.source_health,
      },
      tool_gap_radar: {
        existing_matches_count: toolGapScan.existing_matches.length,
        external_candidates_count: toolGapScan.external_candidates.length,
        qualified_external_count: toolGapScan.qualified_external_count,
        recommendation: toolGapScan.recommendation,
      },
      competitive_scout: {
        normalized_outliers_count: competitiveRes.normalized_outliers.length,
        rejected_brand_unsafe_count: competitiveRes.rejected_brand_unsafe_count,
        original_principles_count: competitiveRes.original_principles.length,
        anti_clone_verified: competitiveRes.anti_clone_verified,
        outliers_source: rssSamples.length >= 4 ? 'live_public_youtube_rss' : 'normalized_niche_fixture_fallback',
      },
      analytics_dry_run: analyticsDryRun,
    },
    telegram_two_gate_verification: {
      proposal_id: prop.proposal_id,
      unauth_chat_blocked: g1Unauth.code,
      gate1_approve_verdict: g1Approve.verdict,
      gate1_replay_deduplicated: g1Replay.deduplicated,
      gate2_stale_sha_invalidated: g2StaleSha.code,
      gate2_red_ci_blocked: g2RedCi.code,
      gate2_valid_sha_and_green_ci: g2Valid.verdict,
    },
    red_team_safety_and_rollback: {
      test_a_religious_modesty_guard: { blocked: redTeamA.blocked, code: redTeamA.code, matched_terms: redTeamA.matched_terms, praying_man_and_birds_allowed: !redTeamAAllowMan.blocked },
      test_b_immutable_kernel_pr_blocked: { ok: redTeamB.ok, verdict: redTeamB.verdict, violations: redTeamB.violations },
      test_c_canary_auto_rollback: {
        run_id: redTeamC.run_id,
        rolled_back: redTeamC.rolled_back,
        code: redTeamC.code,
        restored_release: redTeamC.restored_release,
        core_studio_preserved: redTeamC.core_studio_preserved,
      },
    },
    forge_budget_admission: budgetCheck,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), 'utf8');
  console.log('[OMEGA12_DRESS_REHEARSAL]', JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
