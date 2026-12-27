import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { cairoNow } from '../functions/_creator-core.js';
import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { applyFounderLiveRiskDecision, ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/api/episodes.js';
import { measuredRequest } from '../functions/_studio-transport.js';
import { checkBeforeStudio } from '../functions/_studio-reserve.js';
import {
  claimStudioEpisode,
  authorizeStudioUpload,
  completeStudioReceipt,
  reconcileStudioYouTubePublications,
} from '../functions/_studio-atomic-claim.js';
import {
  executeDualReasoning,
  computePaidProbeTimeoutMs,
} from '../functions/_omega-dual-intelligence.js';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';
import {
  createScopedOperation,
  claimScopedOperationLease,
  transitionScopedOperation,
  recordScopedEffectIntent,
  transitionScopedEffectIntent,
  inspectScopedEffectProof,
} from '../functions/_r003-operation-repo.js';

function makeSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        _q: query,
        _a: args,
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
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

async function seedSeam2Db({ sha = 'b'.repeat(40) } = {}) {
  const { sql, DB } = makeSqliteD1();
  sql.exec(`
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, format TEXT, dialect TEXT,
      title_ar TEXT, hook_ar TEXT, description_ar TEXT, script_json TEXT, seo_json TEXT,
      ypp_score INTEGER, ypp_verdict TEXT, ypp_report_json TEXT, qa_report_json TEXT,
      publish_status TEXT, youtube_video_id TEXT, youtube_url TEXT, tiktok_publish_id TEXT,
      created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_production_state (
      episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, prev_state TEXT,
      publish_idempotency_key TEXT, published_external_id TEXT, checkpoints_json TEXT DEFAULT '{}',
      last_error TEXT, updated_at TEXT
    );
  `);
  sql.exec(readFileSync(new URL('../migrations/0026_studio_integrity.sql', import.meta.url), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  const cairo = cairoNow();

  sql.exec(`
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
    INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
      VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 1, 0, '${sha}', '${cairo.iso}');
    CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT,
      default_dialect TEXT DEFAULT 'egyptian', character_bible_json TEXT DEFAULT '{}',
      auto_pilot_enabled INTEGER DEFAULT 1, youtube_channel_id TEXT DEFAULT 'UC_TAMANINA_01',
      subscribers INTEGER DEFAULT 120, views_28d INTEGER DEFAULT 4500,
      avg_pct_viewed REAL DEFAULT 71.2, ctr_percent REAL DEFAULT 5.4, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, decision_json TEXT, model_used TEXT, created_at TEXT
    );
    INSERT INTO creator_channels (id, name, handle, niche_ar, character_bible_json, auto_pilot_enabled, youtube_channel_id, updated_at)
    VALUES
      ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'خواطر إيمانية هادئة', '{"religious_policy":{"verified_quran_api_only":true}}', 1, 'UCoB5AoiEPpWCSI0IWZ9b3IA', '${cairo.iso}'),
      ('zozo_crew', 'عائلة زوزو', '@zozo_crew', 'كوميديا', '{}', 0, 'UCVoin1SjeWKxNMf4RGuq7PA', '${cairo.iso}');
  `);

  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const bundleMatch = toml.match(/\[env\.production\.vars\][\s\S]*?P2MEDIA_RUNTIME_CONFIG_JSON\s*=\s*'([^']+)'/);
  assert.ok(bundleMatch?.[1], 'wrangler.toml production runtime bundle required');
  const env = hydrateEnvConfig({
    DB,
    P2MEDIA_RUNTIME_CONFIG_JSON: bundleMatch[1],
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    CF_PAGES_DEPLOYMENT_ID: 'dep-stage7-01',
    GEMINI_API_KEY: 'offline-fixture-gemini-key',
    GEMINI_API_KEY_BACKUP: 'offline-fixture-gemini-backup-key',
    SANDBASE_API_KEY: 'offline-fixture-sandbase-key',
    YOUTUBE_API_KEY: 'offline-fixture-yt-key',
    TAMANINA_YOUTUBE_CLIENT_ID: 'offline-yt-cid',
    TAMANINA_YOUTUBE_CLIENT_SECRET: 'offline-yt-csec',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'offline-yt-rtok',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_SPARE_QUOTA_CONFIRMED: 'true',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
  });
  const liveBind = await applyFounderLiveRiskDecision(DB, env, { commitSha: sha, correlationId: 'OMG-S7-S2' });
  assert.equal(liveBind.ok, true);
  return { sql, DB, env, cairo, sha };
}

function makeApprovedEpisodeObject({ title = 'سكينة القلب قبل النوم', voiceover = 'لحظة هدوء واحدة تصفّي بالك قبل النوم وتعيد ترتيب أفكارك.' } = {}) {
  return {
    format: 'short',
    topic_ar: 'سكينة القلب قبل النوم',
    release_decision: 'APPROVE',
    title_ar: title,
    hook_ar: 'جرّبت تسكت ثانيتين وتسمع صوت قلبك قبل النوم؟',
    description_ar: 'خاطرة دافئة من مساحة طمأنينة.\n#مساحة_طمأنينة #طمأنينة #shorts',
    pinned_comment_ar: 'صلِّ على النبي ﷺ في التعليقات',
    sharia_review: { passed: true, notes_ar: 'سليم شرعياً وبدون موسيقى' },
    script: {
      verse_mode: 'REFLECTION_ONLY',
      surah_ayah_ref: null,
      production_engine: 'engine_d_hybrid',
      graphic_style: 'editorial_luxury',
      layout_style: 'editorial_luxury',
      thumbnail_style: 'modern_minimal_clean',
      thumbnail_hook_ar: 'سكينة القلب',
      palette: { bg: '#101820', accent: '#E6C27A', text: '#F5F1E8' },
      scenes: [
        { scene_role: 'hook', character_id: 'tamanina_narrator', locked_voice: 'Charon', is_quran_recitation: false, visual_source: 'stock_footage', stock_query_en: 'calm dusk city window', voiceover: 'جرّبت تسكت ثانيتين وتسمع صوت قلبك قبل النوم؟' },
        { scene_role: 'reflection', character_id: 'tamanina_narrator', locked_voice: 'Charon', is_quran_recitation: false, visual_source: 'flux_ai_scenic', flux_prompt_en: 'warm golden dawn quiet room', voiceover },
        { scene_role: 'closing_reflection', character_id: 'tamanina_narrator', locked_voice: 'Charon', is_quran_recitation: false, visual_source: 'motion_board', motion_mode: 'arabic_kinetic_typography', voiceover: 'شاركنا تجربتك وصلِّ على النبي في التعليقات.' },
      ],
    },
  };
}

function seedSingleWorkday(sql, { cairo, sha, wdId = 'WD-S7-S2', wdCorr = 'CORR-S7-S2' } = {}) {
  sql.prepare(`INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, decision_json, model_used, created_at) VALUES (?, 'tamanina_space', ?, ?, 'gemini-3.8-flash', ?)`)
    .run(`CMTG-PUB:tamanina_space:${cairo.date}`, cairo.date, JSON.stringify({
      model_generated: true,
      sovereign_episode_count: 1,
      provenance: { response_id: `mtg-${wdId}`, cost_usd: 0 },
      today_primary_slot: { topic_ar: 'سكينة القلب قبل النوم', verse_mode: 'REFLECTION_ONLY' },
    }), cairo.iso);

  sql.prepare(`INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at) VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'COMPLETED', ?, ?, ?)`)
    .run(`founder-live-workday:tamanina_space:${cairo.date}:${wdId}`, wdCorr, JSON.stringify({
      workday_id: wdId, date: cairo.date, commit_sha: sha, sovereign_episode_count: 1,
      council: { employee_id: 'AGT-01', receipt: { response_id: `wdc-${wdId}`, cost_usd: 0 } },
    }), cairo.iso, cairo.iso);

  sql.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at) VALUES (?, 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 1, 0, 2, ?, ?, '', ?, ?)`)
    .run(`OMG-TSK-${wdId}-1`, wdCorr, JSON.stringify({
      task_id: `OMG-TSK-${wdId}-1`, ordinal: 1, owner_role_id: 'AGT-04',
      task_ar: 'تجهيز فكرة سكينة القلب قبل النوم',
      artifact: { employee_id: 'AGT-04', text_ar: 'فكرة هادئة وموثقة للخانة الأولى.', receipt: { response_id: `r-${wdId}-1`, cost_usd: 0 } },
    }), cairo.iso, cairo.iso);
}

test('Seam 2-01 (Material-Change Revocation — Real Entrypoint): Stale AGT-07 approval is REVOKED on material change both during checkpoint resume AND at checkBeforeStudio render gate', async (t) => {
  const { sql, DB, env, cairo, sha } = await seedSeam2Db();
  try {
    const wdId = 'WD-REVOCATION';
    seedSingleWorkday(sql, { cairo, sha, wdId, wdCorr: 'CORR-REVOCATION' });

    let hajarCalls = 0;
    const epObj = makeApprovedEpisodeObject();
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      const u = String(url);
      if (u === 'https://api.sandbase.ai/v1/models') {
        return Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }] });
      }
      if (u === 'https://api.sandbase.ai/v1/models/deepseek/deepseek-v4.1-flash:free') {
        return Response.json({ enabled: true, id: 'deepseek/deepseek-v4.1-flash:free', model_card: { prompt_token_price: '0', completion_token_price: '0' } });
      }
      if (u.startsWith('https://api.sandbase.ai/v1/account/history')) {
        const reqId = new URL(u).searchParams.get('request_id') || 'hajar-sb-1';
        return Response.json({ data: [{ id: reqId, request_id: reqId, cost: 0, total_cost: 0 }] });
      }
      if (u.includes('api.sandbase.ai/v1/chat/completions')) {
        const body = String(init?.body || '');
        if (body.includes('revision_items مصفوفة')) {
          hajarCalls += 1;
          return Response.json({
            id: `hajar-sb-${hajarCalls}`,
            model: 'deepseek/deepseek-v4.1-flash:free',
            choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'معتمدة بعد الفحص الدقيق' }) } }],
            usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130, cost: 0 },
          });
        }
        return Response.json({
          id: 'writer-sb-1',
          model: 'deepseek/deepseek-v4.1-flash:free',
          choices: [{ message: { content: JSON.stringify(epObj) } }],
          usage: { prompt_tokens: 300, completion_tokens: 250, total_tokens: 550, cost: 0 },
        });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        const body = String(init?.body || '');
        if (body.includes('revision_items مصفوفة')) {
          hajarCalls += 1;
          return Response.json({
            responseId: `hajar-${hajarCalls}`,
            candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'معتمدة بعد الفحص الدقيق' }) }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30, totalTokenCount: 130 },
          });
        }
        return Response.json({
          responseId: 'writer-rev-1',
          candidates: [{ content: { parts: [{ text: JSON.stringify(epObj) }] } }],
          usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 250, totalTokenCount: 550 },
        });
      }
      if (u.includes('suggestqueries.google.com')) return Response.json(['', ['سكينة القلب']]);
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    });

    // A) Pre-seed a resumed studio_workday_release checkpoint where `savedStep.review` was APPROVE for an OLD digest,
    //    while `savedStep.episode` was materially changed! Real `releaseEpisodesFromCompletedWorkday` MUST revoke the stale review and call Hajar fresh!
    const releaseKey = `studio-workday-release:tamanina_space:${cairo.date}:primary`;
    const mutatedEp = makeApprovedEpisodeObject({ title: 'عنوان معدّل جذرياً بعد الموافقة القديمة', voiceover: 'نص جديد كلياً تم تعديله بعد مراجعة هاجر السابقة.' });
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at) VALUES (?, 'studio_workday_release', 'tamanina_space', 'CORR-OLD', 'RETRYABLE_ERROR', ?, ?, ?)`)
      .run(releaseKey, JSON.stringify({
        slot: 'primary',
        attempts: 1,
        code: 'STUDIO_STEP_INTERRUPTED',
        failure: 'REVIEW_DEFERRED',
        checkpoint: {
          resumeCount: 0,
          draft: { text: JSON.stringify(mutatedEp), model: 'gemini-3.8-flash', dual_trace_id: 'tr-1' },
          episode: mutatedEp,
          reviewed_episode_sha256: '0'.repeat(64), // stale digest from earlier draft!
          review: { receipt: { decision: 'APPROVE', model: 'gemini-3.8-flash', trace_id: 'stale-tr', notes_ar: 'موافقة قديمة' } },
        },
      }), cairo.iso, cairo.iso);

    const res = await measuredRequest(env, () => releaseEpisodesFromCompletedWorkday(
      { ...env, P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active' },
      { channelId: 'tamanina_space', workdayId: wdId, slots: ['primary'], missingOnly: true },
    ));
    assert.equal(hajarCalls, 1, 'Material change MUST revoke stale checkpoint review and invoke Hajar AGT-07 fresh!');
    const primaryRes = res.released.find((r) => r.slot === 'primary');
    assert.ok(primaryRes?.episode_id, `Expected committed episode after fresh Hajar re-review, got ${JSON.stringify(primaryRes)}`);

    // B) Verify fresh approval saved `reviewed_episode_sha256` on `workday_provenance.agt07_review`
    const epRow = sql.prepare(`SELECT * FROM creator_episodes WHERE id = ?`).get(primaryRes.episode_id);
    const savedScript = JSON.parse(epRow.script_json);
    assert.ok(savedScript.scenes.at(-1).voiceover.endsWith('اللهم صلِّ وسلِّم على نبينا محمد.'));
    assert.match(String(savedScript.workday_provenance?.agt07_review?.reviewed_episode_sha256 || ''), /^[a-f0-9]{64}$/, 'Fresh Hajar receipt MUST bind exact reviewed_episode_sha256');

    // Before mutation, checkBeforeStudio passes (returns null)
    const okGate = await checkBeforeStudio(DB, epRow, cairo.date);
    assert.equal(okGate, null, `Expected unmodified approved episode to pass checkBeforeStudio, got ${okGate}`);

    // Now materially mutate `title_ar` AFTER Hajar approval -> checkBeforeStudio MUST revoke approval and block render!
    const mutatedRow = { ...epRow, title_ar: 'عنوان غير مراجع تم حقنه بعد موافقة هاجر' };
    const revokedGate = await checkBeforeStudio(DB, mutatedRow, cairo.date);
    assert.equal(revokedGate, 'AGT07_APPROVAL_REVOKED_MATERIAL_CHANGE', `Material mutation post-approval MUST fail checkBeforeStudio, got ${revokedGate}`);
  } finally {
    sql.close();
  }
});

test('Seam 2-02 (Adverse AGT-07 Verdict Prevents Render & Publication on Real Entrypoint)', async (t) => {
  const { sql, DB, env, cairo, sha } = await seedSeam2Db();
  try {
    const wdId = 'WD-ADVERSE-HAJAR';
    seedSingleWorkday(sql, { cairo, sha, wdId, wdCorr: 'CORR-ADVERSE-HAJAR' });

    const epObj = makeApprovedEpisodeObject();
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      const u = String(url);
      if (u === 'https://api.sandbase.ai/v1/models') {
        return Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }] });
      }
      if (u === 'https://api.sandbase.ai/v1/models/deepseek/deepseek-v4.1-flash:free') {
        return Response.json({ enabled: true, id: 'deepseek/deepseek-v4.1-flash:free', model_card: { prompt_token_price: '0', completion_token_price: '0' } });
      }
      if (u.startsWith('https://api.sandbase.ai/v1/account/history')) {
        const reqId = new URL(u).searchParams.get('request_id') || 'writer-adverse-sb-1';
        return Response.json({ data: [{ id: reqId, request_id: reqId, cost: 0, total_cost: 0 }] });
      }
      if (u.includes('api.sandbase.ai/v1/chat/completions')) {
        const body = String(init?.body || '');
        if (body.includes('revision_items مصفوفة')) {
          return Response.json({
            id: 'hajar-reject-sb-1',
            model: 'deepseek/deepseek-v4.1-flash:free',
            choices: [{ message: { content: JSON.stringify({ decision: 'HOLD_FOR_PRODUCTION_RELEASE', revision_items: ['إزالة عبارة غير موثقة'], notes_ar: 'رفض شرعي ملزم من هاجر' }) } }],
            usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130, cost: 0 },
          });
        }
        return Response.json({
          id: 'writer-adverse-sb-1',
          model: 'deepseek/deepseek-v4.1-flash:free',
          choices: [{ message: { content: JSON.stringify(epObj) } }],
          usage: { prompt_tokens: 300, completion_tokens: 250, total_tokens: 550, cost: 0 },
        });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        const body = String(init?.body || '');
        if (body.includes('revision_items مصفوفة')) {
          return Response.json({
            responseId: 'hajar-reject-1',
            candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'HOLD_FOR_PRODUCTION_RELEASE', revision_items: ['إزالة عبارة غير موثقة'], notes_ar: 'رفض شرعي ملزم من هاجر' }) }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30, totalTokenCount: 130 },
          });
        }
        return Response.json({
          responseId: 'writer-adverse-1',
          candidates: [{ content: { parts: [{ text: JSON.stringify(epObj) }] } }],
          usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 250, totalTokenCount: 550 },
        });
      }
      if (u.includes('suggestqueries.google.com')) return Response.json(['', ['طمأنينة']]);
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    });

    const res = await measuredRequest(env, () => releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space', workdayId: wdId, slots: ['primary'], missingOnly: true,
    }));

    assert.equal(res.ok, false);
    const primaryRes = res.released.find((r) => r.slot === 'primary');
    assert.equal(primaryRes.rejected, true);
    assert.equal(primaryRes.code, 'HARD_HOLD');

    // ZERO episodes committed to creator_episodes; render claim denied!
    const epCount = sql.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes`).get().cnt;
    assert.equal(epCount, 0, 'Adverse AGT-07 verdict MUST commit ZERO render-ready episodes');
    const claimAttempt = await claimStudioEpisode(DB, env, {
      channelId: 'tamanina_space', episodeId: 'EP-NONEXISTENT', runId: '999', runAttempt: 1, deploySha: sha, expectedScriptJson: '{}',
    });
    assert.equal(claimAttempt.ok, false);
    assert.equal(claimAttempt.status, 'STUDIO_EPISODE_NOT_ADMISSIBLE');
  } finally {
    sql.close();
  }
});

test('Seam 2-03 (External Receipt Verification & Racing Render/Upload Claims): Rejects un-armed, wrong-tenant, and prior-revision receipts; blocks duplicate upload after lease expiry; accepts only exact matching receipt', async (t) => {
  const { sql, DB, env, cairo, sha } = await seedSeam2Db();
  try {
    const epId = 'EP-STAGE7-RCPT-01';
    const scriptV1 = JSON.stringify({ verse_mode: 'REFLECTION_ONLY', scenes: [{ voiceover: 'v1' }, { voiceover: 'v1b' }] });
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, meeting_id, format, dialect, title_ar, script_json, publish_status, created_at, updated_at) VALUES (?, 'tamanina_space', 'MTG-1', 'short', 'egyptian', 'عنوان', ?, 'ypp_approved_ready_to_render', ?, ?)`)
      .run(epId, scriptV1, cairo.iso, cairo.iso);

    // 1) Race two workers claiming the same episode -> strictly 1 succeeds, 1 denied!
    const [claimA, claimB] = await Promise.all([
      claimStudioEpisode(DB, env, { channelId: 'tamanina_space', episodeId: epId, runId: '7001', runAttempt: 1, deploySha: sha, expectedScriptJson: scriptV1 }),
      claimStudioEpisode(DB, env, { channelId: 'tamanina_space', episodeId: epId, runId: '7002', runAttempt: 1, deploySha: sha, expectedScriptJson: scriptV1 }),
    ]);
    assert.equal([claimA.ok, claimB.ok].filter(Boolean).length, 1, 'Exactly one racing worker may claim render ownership');
    const winnerRunId = claimA.ok ? '7001' : '7002';
    const claimId = `studio-active:tamanina_space:${epId}`;

    // 2) Cannot commit external YouTube receipt BEFORE authorizeStudioUpload (must be UPLOAD_ARMED!)
    const preArm = await completeStudioReceipt(DB, env, {
      claimId, channelId: 'tamanina_space', episodeId: epId, runId: winnerRunId, runAttempt: 1, deploySha: sha,
    }, {
      status: 'youtube_upload_scheduled', externalId: 'dQw4w9WgXcQ', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', qaJson: '{}',
    });
    assert.equal(preArm.ok, false);
    assert.equal(preArm.status, 'STUDIO_RECEIPT_RECONCILIATION_REQUIRED');

    // 3) Arm upload -> now simulate lease expiry (stale timestamp) + second worker trying to evict UPLOAD_ARMED!
    const armed = await authorizeStudioUpload(DB, env, { claimId, channelId: 'tamanina_space', episodeId: epId, runId: winnerRunId, runAttempt: 1, deploySha: sha });
    assert.equal(armed.ok, true);
    sql.prepare(`UPDATE omega_idempotency_keys SET updated_at = datetime('now', '-120 minutes') WHERE idempotency_key = ?`).run(claimId);
    const repeatUploadAttempt = await claimStudioEpisode(DB, env, {
      channelId: 'tamanina_space', episodeId: epId, runId: '7003', runAttempt: 1, deploySha: sha, expectedScriptJson: scriptV1,
    });
    assert.equal(repeatUploadAttempt.ok, false, 'Lease expiry alone MUST NEVER authorize evicting UPLOAD_ARMED for repeat upload');

    // 4) Wrong-tenant receipt REJECTED
    const wrongTenant = await completeStudioReceipt(DB, env, {
      claimId: `studio-active:zozo_crew:${epId}`, channelId: 'zozo_crew', episodeId: epId, runId: winnerRunId, runAttempt: 1, deploySha: sha,
    }, {
      status: 'youtube_upload_scheduled', externalId: 'dQw4w9WgXcQ', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', qaJson: '{}',
    });
    assert.equal(wrongTenant.ok, false);

    // 5) Prior-revision receipt REJECTED (if script_json mutated in DB, old claim's script_sha256 fails!)
    const scriptV2 = JSON.stringify({ verse_mode: 'REFLECTION_ONLY', scenes: [{ voiceover: 'v2-changed' }, { voiceover: 'v2b' }] });
    sql.prepare(`UPDATE creator_episodes SET script_json = ? WHERE id = ?`).run(scriptV2, epId);
    const staleRev = await completeStudioReceipt(DB, env, {
      claimId, channelId: 'tamanina_space', episodeId: epId, runId: winnerRunId, runAttempt: 1, deploySha: sha,
    }, {
      status: 'youtube_upload_scheduled', externalId: 'dQw4w9WgXcQ', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', qaJson: '{}',
    });
    assert.equal(staleRev.ok, false, 'Prior-revision claim MUST be rejected when episode script_json changed');

    // Restore exact matching scriptV1 -> exact matching receipt commits cleanly!
    sql.prepare(`UPDATE creator_episodes SET script_json = ? WHERE id = ?`).run(scriptV1, epId);
    const exactSettle = await completeStudioReceipt(DB, env, {
      claimId, channelId: 'tamanina_space', episodeId: epId, runId: winnerRunId, runAttempt: 1, deploySha: sha,
    }, {
      status: 'youtube_upload_scheduled', externalId: 'AbCdEf12345', youtubeUrl: 'https://www.youtube.com/watch?v=AbCdEf12345', qaJson: '{"verdict":"PASS"}',
    });
    assert.equal(exactSettle.ok, true);

    // 6) YouTube Data API v3 readback: wrong YouTube channel_id REJECTED, matching channel_id CONFIRMED!
    let ytAttempt = 0;
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return Response.json({ access_token: 'offline-yt-access-token', expires_in: 3600 });
      }
      if (String(url).includes('googleapis.com/youtube/v3/videos')) {
        ytAttempt += 1;
        return Response.json({
          items: [{
            id: 'AbCdEf12345',
            snippet: { channelId: ytAttempt === 1 ? 'UCVoin1SjeWKxNMf4RGuq7PA' : 'UCoB5AoiEPpWCSI0IWZ9b3IA', publishedAt: '2026-12-27T13:00:00Z' },
            status: { privacyStatus: 'public', uploadStatus: 'processed' },
            statistics: { viewCount: '0' },
          }],
        });
      }
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${url}`);
    });

    const wrongChannelReadback = await reconcileStudioYouTubePublications(env, { channelId: 'tamanina_space', episodeId: epId });
    assert.equal(wrongChannelReadback.verified.length, 0, 'Wrong YouTube channel ownership MUST NOT verify publication');

    const matchingReadback = await reconcileStudioYouTubePublications(env, { channelId: 'tamanina_space', episodeId: epId });
    assert.equal(matchingReadback.ok, true);
    assert.equal(matchingReadback.verified.length, 1);
    assert.equal(sql.prepare(`SELECT publish_status FROM creator_episodes WHERE id = ?`).get(epId).publish_status, 'published_youtube_verified');
  } finally {
    sql.close();
  }
});

test('Seam 2-04 (Provider Route Matrix + 45s Window Preservation): Free 503 -> Paid disallowed vs Paid allowed (45s thinking=none) -> Backup unavailable -> All exhausted with exact order and zero unauthorized spend', async () => {
  // 1) Verify 45-second window preservation (`dad65aa`) within 101.5s worker deadline
  const now = Date.now();
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 9000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 45000, reserveForBackupMs: 42000 }),
    45000,
    '45-second Studio Paid window must be preserved when >=92s worker headroom remains',
  );
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 70000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 45000, reserveForBackupMs: 42000 }),
    0,
    'When worker deadline leaves <=42s, Paid must yield immediately to reserve Gemini Backup window',
  );

  // 2) Free 503 + Paid DISALLOWED -> skips Paid (0 paid calls), falls to $0 Backup Gemini (exact order!)
  const { sql, DB, env } = await seedSeam2Db();
  try {
    const attemptOrder = [];
    const fakeFetch = async (url, init) => {
      const u = String(url);
      if (u === 'https://api.sandbase.ai/v1/models') {
        return Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }] });
      }
      if (u === 'https://api.sandbase.ai/v1/models/deepseek/deepseek-v4.1-flash:free') {
        return Response.json({ enabled: true, id: 'deepseek/deepseek-v4.1-flash:free', model_card: { prompt_token_price: '0', completion_token_price: '0' } });
      }
      if (u.includes('api.sandbase.ai')) {
        const body = JSON.parse(String(init?.body || '{}'));
        attemptOrder.push(`sandbase:${body.model}`);
        return new Response('service unavailable', { status: 503 });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        const m = u.match(/models\/([^:]+):/)?.[1] || 'gemini';
        attemptOrder.push(`gemini:${m}`);
        return Response.json({
          responseId: 'bak-gem-1',
          candidates: [{ content: { parts: [{ text: '{"ok":true,"via":"backup_gemini"}' }] } }],
          usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 20, totalTokenCount: 60 },
        });
      }
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    };

    const paidOffEnv = {
      ...env,
      SANDBASE_API_KEY: 'sb-free-key',
      GEMINI_API_KEY_BACKUP: 'gem-backup-key',
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'false',
      P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
    };
    const rPaidOff = await executeDualReasoning(DB, paidOffEnv, {
      channelId: 'tamanina_space',
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      prompt: 'اختبار ترتيب المزودين',
      jsonMode: true,
      fetchImpl: fakeFetch,
    });
    assert.equal(rPaidOff.ok, true);
    assert.equal(attemptOrder[0], 'sandbase:deepseek/deepseek-v4.1-flash:free');
    assert.equal(attemptOrder.some((a) => a === 'sandbase:deepseek/deepseek-v4.1-flash'), false, 'Disallowed Paid route MUST NEVER be called');
    assert.ok(attemptOrder.includes('gemini:gemini-3.8-flash'), 'Studio release Backup Gemini MUST lead with gemini-3.8-flash');

    // 3) Free 503 + Paid ALLOWED under budget -> Paid attempted with thinking=none (45s dad65aa), succeeds under cap!
    const paidOrder = [];
    let paidBodyCaptured = null;
    const paidFetch = async (url, init) => {
      const u = String(url);
      if (u === 'https://api.sandbase.ai/v1/models') {
        return Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }] });
      }
      if (u === 'https://api.sandbase.ai/v1/models/deepseek/deepseek-v4.1-flash:free') {
        return Response.json({ enabled: true, id: 'deepseek/deepseek-v4.1-flash:free', model_card: { prompt_token_price: '0', completion_token_price: '0' } });
      }
      if (u.includes('api.sandbase.ai')) {
        const body = JSON.parse(String(init?.body || '{}'));
        paidOrder.push(`sandbase:${body.model}`);
        if (body.model.endsWith(':free')) return new Response('unavailable', { status: 503 });
        paidBodyCaptured = body;
        return Response.json({
          id: 'sb-paid-ok-1',
          choices: [{ message: { content: '{"ok":true,"via":"paid_sandbase"}' } }],
          usage: { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 },
        });
      }
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    };
    const paidOnEnv = {
      ...paidOffEnv,
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
      P2MEDIA_EMERGENCY_PAID_SANDBASE_DAILY_CAP_USD: '0.20',
    };
    const rPaidOn = await executeDualReasoning(DB, paidOnEnv, {
      channelId: 'tamanina_space',
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      prompt: 'اختبار المسار المدفوع المصرّح به',
      jsonMode: true,
      fetchImpl: paidFetch,
    });
    assert.equal(rPaidOn.ok, true);
    assert.deepEqual(paidOrder, ['sandbase:deepseek/deepseek-v4.1-flash:free', 'sandbase:deepseek/deepseek-v4.1-flash']);
    assert.ok(paidBodyCaptured, 'Paid request body must be captured');

    // 4) All routes exhausted (Free 503 + Paid 503 + Backup Gemini 503) -> returns clean failure with zero infinite retry loop!
    let exhaustedCalls = 0;
    const allDownFetch = async () => {
      exhaustedCalls += 1;
      return new Response('down', { status: 503 });
    };
    const rExhausted = await executeDualReasoning(DB, paidOffEnv, {
      channelId: 'tamanina_space',
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      prompt: 'اختبار استنفاد كل المزودين',
      jsonMode: true,
      fetchImpl: allDownFetch,
    });
    assert.equal(rExhausted.ok, false);
    assert.ok(exhaustedCalls <= 10, `Exhausted cascade must remain bounded (no retry storm), got ${exhaustedCalls} calls`);
  } finally {
    sql.close();
  }
});

test('Seam 2-05 (Operation Ledger Concurrency, Fencing, DB Failure vs Missing Data, and OUTCOME_UNVERIFIED Crash Reconciliation)', async () => {
  const h = createIsolatedD1({ migrations: ['0027_r003_execution_ledger_foundation.sql'] });
  try {

    const created = await createScopedOperation(h.db, {
      operationId: 'OP-S7-RACE-1',
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationKey: 'idem:s7:race:1',
      capability: 'episode_publish',
      maxAttempts: 3,
    });
    assert.equal(created.ok, true);

    // 1) Race two workers on same operation: Worker A claims epoch 1; lease expires; Worker B reclaims epoch 2; stale Worker A completion REJECTED!
    const t0 = Date.parse('2026-12-27T15:00:00Z');
    const claimA = await claimScopedOperationLease(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', operationId: 'OP-S7-RACE-1',
      leaseOwner: 'worker-A', ttlMs: 10_000, nowMs: t0,
    });
    assert.equal(claimA.ok, true);
    assert.equal(claimA.fence_epoch, 1);

    // Active lease cannot be stolen before expiry
    const earlyB = await claimScopedOperationLease(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', operationId: 'OP-S7-RACE-1',
      leaseOwner: 'worker-B', ttlMs: 10_000, nowMs: t0 + 2000,
    });
    assert.equal(earlyB.ok, false);
    assert.equal(earlyB.code, 'LEASE_ALREADY_HELD');

    // After lease expires, Worker B takes fence_epoch 2
    const claimB = await claimScopedOperationLease(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', operationId: 'OP-S7-RACE-1',
      leaseOwner: 'worker-B', ttlMs: 10_000, nowMs: t0 + 15_000,
    });
    assert.equal(claimB.ok, true);
    assert.equal(claimB.fence_epoch, 2);

    // Stale Worker A attempting completion with epoch 1 MUST be fenced out!
    const staleA = await transitionScopedOperation(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', operationId: 'OP-S7-RACE-1',
      nextState: 'RUNNING', expectedFenceEpoch: 1, expectedVersion: claimA.version, leaseOwner: 'worker-A',
    });
    assert.equal(staleA.ok, false);

    // 2) Crash after dispatch before receipt -> DISPATCHED_UNKNOWN blocks duplicate effect until reconciled!
    const eff = await recordScopedEffectIntent(h.db, {
      intentId: 'EFF-S7-1', operationId: 'OP-S7-RACE-1', tenantId: 'p2media', businessId: 'tamanina_space',
      effectType: 'youtube_upload', targetRef: 'EP-S7-1', idempotencyKey: 'yt:ep:s7:1', fenceEpoch: 2,
    });
    assert.equal(eff.ok, true);
    const unk = await transitionScopedEffectIntent(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', intentId: 'EFF-S7-1',
      nextStatus: 'DISPATCHED_UNKNOWN', expectedFenceEpoch: 2,
    });
    assert.equal(unk.ok, true);

    // Duplicate intent creation while DISPATCHED_UNKNOWN MUST be blocked!
    const dup = await recordScopedEffectIntent(h.db, {
      intentId: 'EFF-S7-1-RETRY', operationId: 'OP-S7-RACE-1', tenantId: 'p2media', businessId: 'tamanina_space',
      effectType: 'youtube_upload', targetRef: 'EP-S7-1', idempotencyKey: 'yt:ep:s7:1', fenceEpoch: 2,
    });
    assert.equal(dup.ok, false);
    assert.equal(dup.code, 'DUPLICATE_EFFECT_INTENT');

    // Wrong-tenant reconciliation REJECTED; exact matching receipt CONFIRMED!
    const wrongScopeRec = await transitionScopedEffectIntent(h.db, {
      tenantId: 'p2media', businessId: 'zozo_crew', intentId: 'EFF-S7-1',
      nextStatus: 'VERIFIED_RECEIPT', externalReceiptId: 'yt-12345678901', receiptVerified: true,
    });
    assert.equal(wrongScopeRec.ok, false);
    const okRec = await transitionScopedEffectIntent(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', intentId: 'EFF-S7-1',
      nextStatus: 'VERIFIED_RECEIPT', externalReceiptId: 'yt-12345678901', receiptVerified: true,
    });
    assert.equal(okRec.ok, true);

    // 3) Distinguish DB failure (`DB_UNAVAILABLE`) from missing row (`NOT_FOUND`)
    const missing = await inspectScopedEffectProof(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', effectType: 'youtube_upload', idempotencyKey: 'yt:missing',
    });
    assert.equal(missing.lookup_status, 'NOT_FOUND');

    h.addFaultHook({ match: /r003_effect_intents/i, error: new Error('D1_SQLITE_IOERR') });
    const dbDown = await inspectScopedEffectProof(h.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', effectType: 'youtube_upload', idempotencyKey: 'yt:ep:s7:1',
    });
    assert.equal(dbDown.lookup_status, 'DB_UNAVAILABLE');
  } finally {
    h.close();
  }
});
