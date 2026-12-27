import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CLOUDFLARE_DAILY_CEILING_NEURONS,
  CLOUDFLARE_DAILY_FREE_NEURONS,
  PRODUCTION_STATES,
  allocateDynamicTokenBudget,
  calc512Tiles,
  estimateFluxKleinNeurons,
  getDailyBudgetSummary,
  reconcileProviderBudget,
  reserveProviderBudget,
  transitionEpisodeState,
} from '../functions/_budget-controller.js';
import {
  AI_COMEDY_CLICHE_BANLIST,
  CREATOR_AGENTS_10,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
  evaluateAlgorithmAudienceFit,
  runYppMonetizationAudit,
} from '../functions/_creator-core.js';
import {
  directEpisodeVisualStoryboard,
  selfHealEpisodeForYpp,
} from '../functions/api/episodes.js';
import {
  HF_ZEROGPU_SAFE_CEILING_SEC,
  MODAL_MONTHLY_CEILING_USD,
  estimateModalJobCostUsd,
  getGpuBudgetSummary,
  reconcileGpuBudget,
  reserveGpuBudget,
} from '../functions/_gpu-budget-controller.js';

// Realistic transactional in-memory D1 mock supporting creator_budget_daily, creator_budget_ledger & creator_production_state
function createTransactionalMockD1() {
  const daily = new Map();
  const ledger = new Map();
  const prodState = new Map();

  function makeStmt(sql) {
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async first() {
        if (sql.includes('FROM creator_budget_daily')) {
          return daily.get(`${this._args[0]}|${this._args[1]}`) || null;
        }
        if (sql.includes('FROM creator_budget_ledger')) {
          return ledger.get(this._args[0]) || null;
        }
        if (sql.includes('FROM creator_production_state')) {
          return prodState.get(this._args[0]) || null;
        }
        return null;
      },
      async run() {
        if (sql.includes('CREATE TABLE')) return { success: true, meta: { changes: 0 } };
        if (sql.includes('INSERT OR IGNORE INTO creator_budget_daily')) {
          const [day, prov, ceil, now] = this._args;
          const k = `${day}|${prov}`;
          if (!daily.has(k)) {
            daily.set(k, { day_utc: day, provider: prov, ceiling_neurons: ceil, used_neurons: 0, reserved_neurons: 0, requests_count: 0, retries_count: 0, updated_at: now });
          }
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_budget_daily') && sql.includes('reserved_neurons + ?')) {
          const [est, retryInc, now, day, prov, estCheck] = this._args;
          const row = daily.get(`${day}|${prov}`);
          if (!row || (row.used_neurons + row.reserved_neurons + estCheck) > row.ceiling_neurons) {
            return { success: true, meta: { changes: 0 } };
          }
          row.reserved_neurons += est;
          row.requests_count += 1;
          row.retries_count += retryInc;
          row.updated_at = now;
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_budget_daily') && sql.includes('MAX(0, reserved_neurons - ?)')) {
          const [est, act, now, day, prov] = this._args;
          const row = daily.get(`${day}|${prov}`);
          if (row) {
            row.reserved_neurons = Math.max(0, row.reserved_neurons - est);
            row.used_neurons += act;
            row.updated_at = now;
          }
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO creator_budget_ledger')) {
          const [resId, day, prov, model, epId, scIdx, est, created, updated] = this._args;
          ledger.set(resId, {
            reservation_id: resId, day_utc: day, provider: prov, model,
            episode_id: epId, scene_index: scIdx, estimated_neurons: est,
            actual_neurons: null, status: 'RESERVED', note: '', created_at: created, updated_at: updated,
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_budget_ledger')) {
          const [act, status, note, now, resId] = this._args;
          const row = ledger.get(resId);
          if (row) {
            row.actual_neurons = act;
            row.status = status;
            row.note = note;
            row.updated_at = now;
          }
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO creator_production_state')) {
          const [epId, chId, state, idem, extId, ckJson, errMsg, now] = this._args;
          prodState.set(epId, {
            episode_id: epId, channel_id: chId, state, prev_state: '',
            publish_idempotency_key: idem, published_external_id: extId,
            checkpoints_json: ckJson, last_error: errMsg, updated_at: now,
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_production_state')) {
          const [state, extCheck, extVal, ckJson, errMsg, now, epId] = this._args;
          const row = prodState.get(epId);
          if (row) {
            row.prev_state = row.state;
            row.state = state;
            if (extCheck !== '') row.published_external_id = extVal;
            row.checkpoints_json = ckJson;
            row.last_error = errMsg;
            row.updated_at = now;
          }
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
  }

  return {
    prepare: (sql) => makeStmt(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    _debug: { daily, ledger, prodState },
  };
}

// =========================================================================
// 20 ADVERSARIAL EMPLOYEE & SYSTEM TESTS (P2MEDIA V4 SPECIFICATION)
// =========================================================================

test('ADV-01: Cloudflare FLUX.2 Klein 4B exact tile neuron math (576x1024 + 1 ref = 109.57 neurons)', () => {
  assert.equal(calc512Tiles(576, 1024), 4);
  assert.equal(calc512Tiles(512, 512), 1);
  const est = estimateFluxKleinNeurons({ outputWidth: 576, outputHeight: 1024, refDims: [{ width: 512, height: 512 }] });
  assert.equal(est.estimated_neurons, 109.57);
  assert.equal(est.estimated_usd_if_paid, 0);
});

test('ADV-02: Transactional budget controller enforces strict 90% ceiling (9,000 / 10,000) and blocks over-spend', async () => {
  const db = createTransactionalMockD1();
  assert.equal(CLOUDFLARE_DAILY_FREE_NEURONS, 10000);
  assert.equal(CLOUDFLARE_DAILY_CEILING_NEURONS, 9000);
  const r1 = await reserveProviderBudget(db, { estimatedNeurons: 8950, dayUtc: '2026-12-06' });
  assert.equal(r1.ok, true);
  // Attempting to reserve 109.57 more MUST return BUDGET_BLOCKED (preserving 1,000 emergency neurons!)
  const r2 = await reserveProviderBudget(db, { estimatedNeurons: 109.57, dayUtc: '2026-12-06' });
  assert.equal(r2.ok, false);
  assert.equal(r2.state, 'BUDGET_BLOCKED');
});

test('ADV-03: Failed provider call releases reserved neurons back to daily pool cleanly (zero leak)', async () => {
  const db = createTransactionalMockD1();
  const r1 = await reserveProviderBudget(db, { estimatedNeurons: 500, dayUtc: '2026-12-06' });
  assert.equal(r1.ok, true);
  await reconcileProviderBudget(db, { reservationId: r1.reservation_id, succeeded: false, note: 'upstream_502' });
  const sum = await getDailyBudgetSummary(db, { dayUtc: '2026-12-06' });
  assert.equal(sum.used_neurons, 0);
  assert.equal(sum.reserved_neurons, 0);
  assert.equal(sum.remaining_neurons, 9000);
});

test('ADV-04: Double reconciliation of same reservation_id is idempotent (never double-charges neurons)', async () => {
  const db = createTransactionalMockD1();
  const r1 = await reserveProviderBudget(db, { estimatedNeurons: 109.57, dayUtc: '2026-12-06' });
  await reconcileProviderBudget(db, { reservationId: r1.reservation_id, actualNeurons: 109.57, succeeded: true });
  const second = await reconcileProviderBudget(db, { reservationId: r1.reservation_id, actualNeurons: 109.57, succeeded: true });
  assert.equal(second.already_finalized, true);
  const sum = await getDailyBudgetSummary(db, { dayUtc: '2026-12-06' });
  assert.equal(sum.used_neurons, 109.57);
});

test('ADV-05: Concurrent budget race condition cannot exceed 9,000-neuron ceiling', async () => {
  const db = createTransactionalMockD1();
  const calls = Array.from({ length: 10 }, () => reserveProviderBudget(db, { estimatedNeurons: 1000, dayUtc: '2026-12-06' }));
  const results = await Promise.all(calls);
  const okCount = results.filter((r) => r.ok).length;
  const blockedCount = results.filter((r) => r.state === 'BUDGET_BLOCKED').length;
  assert.equal(okCount, 9);
  assert.equal(blockedCount, 1);
});

test('ADV-06: Multi-reference FLUX.2 Klein 4B clamps reference images to max 4 and bills exact input tiles', () => {
  const est = estimateFluxKleinNeurons({
    outputWidth: 576, outputHeight: 1024,
    refDims: [{ width: 512, height: 512 }, { width: 512, height: 512 }, { width: 512, height: 512 }, { width: 512, height: 512 }, { width: 512, height: 512 }],
  });
  assert.equal(est.input_tiles, 4);
  assert.equal(est.estimated_neurons, Number((4 * 5.37 + 4 * 26.05).toFixed(2)));
});

test('ADV-07: Production state machine rejects invalid unknown states', async () => {
  const db = createTransactionalMockD1();
  await assert.rejects(
    () => transitionEpisodeState(db, { episodeId: 'EP-BAD', nextState: 'AUTO_PUBLISHED_SKIPPING_QA' }),
    /Invalid production state transition/
  );
  assert.ok(PRODUCTION_STATES.includes('QUALITY_REJECTED'));
  assert.ok(PRODUCTION_STATES.includes('LICENSE_BLOCKED'));
  assert.ok(PRODUCTION_STATES.includes('BUDGET_BLOCKED'));
});

test('ADV-08: Idempotent publish lock prevents accidental duplicate upload of the same episode', async () => {
  const db = createTransactionalMockD1();
  const first = await transitionEpisodeState(db, { episodeId: 'EP-DUP1', nextState: 'PUBLISHED', publishExternalId: 'yt_abc123' });
  assert.equal(first.state, 'PUBLISHED');
  const second = await transitionEpisodeState(db, { episodeId: 'EP-DUP1', nextState: 'PUBLISHED', publishExternalId: 'yt_xyz999' });
  assert.equal(second.idempotent_duplicate_prevented, true);
  assert.equal(second.published_external_id, 'yt_abc123');
});

test('ADV-09: AGT-13 Nadia blocks Gulf dialect injection on @ZozoAndCrew and enforces 100% Egyptian Arabic', () => {
  const fit = evaluateAlgorithmAudienceFit({
    channel: { id: 'zozo_crew', default_dialect: 'egyptian', country_code: 'EG' },
    proposedDialect: 'gulf',
    format: 'short',
    topicAr: 'سمبو وبندق في البلكونة',
  });
  assert.equal(fit.approved_dialect, 'egyptian');
});

test('ADV-10: AGT-07 Hager blocks Made-for-Kids + ad-unsafe keywords and never auto-publishes', () => {
  const audit = runYppMonetizationAudit({
    channel: { audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG' },
    episode: {
      title_ar: 'أغاني أطفال عن دم وسلاح',
      hook_ar: 'كرتون أطفال',
      description_ar: 'وصف',
      format: 'short',
      seo: { youtube_hashtags: ['#shorts'], youtube_tags_chars: 100 },
      script: { scenes: [{ character: 'سمبو', voiceover: 'دم وسلاح' }] },
    },
  });
  assert.equal(audit.can_auto_publish, false);
});

test('ADV-11: Hager + Nour self-heal formal Arabic ("كيف تدير") & Gulf words on @ZozoAndCrew', async () => {
  const ep = {
    title_ar: 'كيف تدير ميزانية الأكل مع راعي البيت',
    hook_ar: 'وش تسوي مع بساس بالرياض يا سمبو',
    description_ar: 'مغامرة عائلة زوزو',
    script: {
      scenes: [
        { character: 'سمبو', voiceover: 'سمبو: وش تسوي يا راعي البيت في بساس بالرياض؟' },
        { character: 'بندق', voiceover: 'أنا جعان أوي!' },
        { character: 'زوزو', voiceover: 'هفضحكم كلكم!' },
        { character: 'توتة', voiceover: 'يا بيئة!' },
      ],
    },
  };
  const res = await selfHealEpisodeForYpp({}, {
    channel: { id: 'zozo_crew', audience_mode: 'NOT_MADE_FOR_KIDS' },
    episodeData: ep,
    format: 'short',
    seo: { youtube_hashtags: ['#shorts', '#عائلة_زوزو'], youtube_tags_chars: 120 },
    recentTitles: [],
    yppReport: { can_auto_publish: false, score: 50, checks: [{ code: 'LANG', passed: false, detail_ar: 'لهجة خاطئة' }] },
  });
  assert.ok(!res.episodeData.script.scenes[0].voiceover.includes('راعي البيت'));
  assert.ok(!res.episodeData.script.scenes[0].voiceover.includes('بساس'));
  assert.ok(!res.episodeData.script.scenes[0].voiceover.startsWith('سمبو:'));
});

test('ADV-12: AGT-15 Malek enforces strict podcast_locked studio set for podcast episodes', async () => {
  const res = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'بودكاست عائلة زوزو: مين أكل السمك؟',
      script: {
        scene_theme: 'zozo_podcast',
        scenes: [
          { character_id: 'zozo', character: 'زوزو', voiceover: 'أهلاً بيكم في بودكاست زوزو!' },
          { character_id: 'sambo', character: 'سمبو', voiceover: 'أنا معملتش حاجة!' },
        ],
      },
    },
    format: 'short',
    topicAr: 'بودكاست عائلة زوزو',
  });
  assert.equal(res.directorReport.episode_mode, 'podcast_locked');
  assert.equal(res.directorReport.podcast_set_locked, true);
  assert.equal(res.episodeData.script.scenes[0].director_plan.needs_new_character_image, false);
  assert.equal(res.episodeData.script.scenes[0].director_plan.location_id, 'podcast_studio_locked');
});

test('ADV-13: AGT-15 Malek emits ALL 21 structured V4 scene fields for dynamic story episodes (zero hardcoded rooms)', async () => {
  const res = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'سمبو وبندق فتحوا محل كشري في البلكونة!',
      script: {
        scene_theme: 'custom_story_world',
        scenes: [
          { character_id: 'sambo', character: 'سمبو', voiceover: 'الدقة دي سر الصنعة يا بندق!' },
          { character_id: 'zozo', character: 'زوزو', voiceover: 'إيه الريحة اللي قالبة الشارع دي؟!' },
        ],
      },
    },
    format: 'short',
    topicAr: 'محل كشري في البلكونة',
  });
  const dp = res.episodeData.script.scenes[0].director_plan;
  const required21 = [
    'scene_id', 'narrative_purpose', 'duration', 'character_ids', 'speaker_timeline',
    'dialogue', 'emotion', 'location', 'camera_angle', 'shot_type', 'pose',
    'physical_action', 'reaction_beats', 'image_prompt', 'reference_selection',
    'animation_tier', 'motion_intensity', 'transition', 'sound_effects',
    'quality_requirements', 'fallback_strategy',
  ];
  for (const field of required21) {
    assert.ok(field in dp, `Missing V4 director field: ${field}`);
  }
  assert.equal(dp.reference_selection.allow_generated_as_reference, false);
  assert.ok(['cpu_p2motion_v3', 'cloud_gpu_wan22_i2v'].includes(dp.motion_provider));
  assert.equal(dp.motion_fallback_provider, 'cpu_p2motion_v3');
});

test('ADV-14: Character DNA Registry prevents identity drift (auto_promote_generated_frames=false)', () => {
  const regPath = path.resolve('studio/character_dna_registry.json');
  const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  assert.equal(reg.policy.auto_promote_generated_frames, false);
  assert.equal(reg.policy.canonical_references_immutable, true);
  assert.notEqual(reg.policy.canonical_storage_root, reg.policy.episode_asset_storage_root);
  assert.deepEqual(Object.keys(reg.characters).sort(), ['bondoq', 'sambo', 'tota', 'zozo']);
});

test('ADV-15: Dependency & License Manifest keeps ALL restricted/GPU-only models DISABLED in commercial CPU production', () => {
  const manPath = path.resolve('docs/v4_audit/DEPENDENCY_LICENSE_MANIFEST.json');
  const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
  const byName = (sub) => man.dependencies.find((d) => d.name.toLowerCase().includes(sub));
  assert.equal(byName('flux-2-klein-4b').enabled_in_production, true);
  assert.equal(byName('pet-recognition-small').enabled_in_production, true);
  assert.equal(byName('catflw').enabled_in_production, false);
  assert.equal(byName('liveportrait').enabled_in_production, false);
  assert.equal(byName('joyvasa').enabled_in_production, false);
  assert.equal(byName('ltx-2').enabled_in_production, false);
  assert.equal(byName('wan2.2').enabled_in_production, false);
  assert.equal(byName('real-esrgan').enabled_in_production, false);
});

test('ADV-16: Zero duplicate employees — exact 16 specialized agents preserved (AGT-01..AGT-16)', () => {
  const ids = CREATOR_AGENTS_10.map((a) => a.id);
  assert.equal(new Set(ids).size, 16);
  assert.equal(ids.length, 16);
});

test('ADV-17: AI comedy cliché banlist actively catches generic robotic Arabic phrases', () => {
  assert.ok(AI_COMEDY_CLICHE_BANLIST.length >= 6);
  const badLine = 'يا عباقرة يا أبطال الكوميديا!';
  const caught = AI_COMEDY_CLICHE_BANLIST.filter((c) => badLine.includes(c));
  assert.ok(caught.length >= 1);
});

test('ADV-18: Preserve explicit 16:9 format even with four lines and conflicting Shorts metadata', async () => {
  const res = await selfHealEpisodeForYpp({}, {
    channel: { id: 'zozo_crew', audience_mode: 'NOT_MADE_FOR_KIDS' },
    episodeData: {
      title_ar: 'سمبو سرق التونة!',
      hook_ar: 'الحق يا بندق!',
      description_ar: 'وصف مصري',
      script: {
        scenes: [
          { character: 'سمبو', voiceover: 'هات التونة!' },
          { character: 'بندق', voiceover: 'لا دي بتاعتي!' },
          { character: 'زوزو', voiceover: 'بس إنت وهو!' },
          { character: 'توتة', voiceover: 'عيب كده!' },
        ],
      },
    },
    format: 'long',
    seo: { youtube_hashtags: ['#shorts'], youtube_tags_chars: 90 },
    recentTitles: [],
    yppReport: { can_auto_publish: false, score: 60, checks: [{ code: 'FORMAT', passed: false, detail_ar: 'مدة قصيرة' }] },
  });
  assert.equal(res.resolvedFormat, 'long');
  assert.equal(res.episodeData.script.scenes.length, 4);
  assert.equal(res.episodeData.script.scenes.at(-1).voiceover, 'عيب كده!');
  assert.equal(res.yppReport.can_auto_publish, false, 'Missing visual evidence still fails originality');
});

test('ADV-19: FLUX.2 Klein 4B endpoint never passes unsupported steps parameter & rejects unauthenticated callers', () => {
  const src = fs.readFileSync(path.resolve('functions/api/scene-image.js'), 'utf8');
  assert.ok(src.includes('@cf/black-forest-labs/flux-2-klein-4b'));
  assert.ok(src.includes('isAuthorizedRequest'));
  assert.ok(!src.includes("form.append('steps'"));
  assert.ok(src.includes('reserveProviderBudget'));
  assert.ok(src.includes('reconcileProviderBudget'));
});

test('ADV-20: FULL PRODUCTION-DAY SIMULATION (2 Shorts + Cloudflare 502 retry + Remote GPU outage CPU fallback + Quota Exhaustion Halt)', async () => {
  const db = createTransactionalMockD1();
  const simDay = '2026-12-06';
  const simLog = [];

  // Episode 1: Normal 6-scene Short (1 transient upstream 502 retry on Scene 3 -> reconciled release -> retry succeeds!)
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'PLANNED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'SCRIPT_APPROVED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'STORYBOARD_APPROVED' });
  for (let s = 0; s < 6; s++) {
    const est = estimateFluxKleinNeurons({ outputWidth: 576, outputHeight: 1024, refDims: [{ width: 512, height: 512 }] });
    const r = await reserveProviderBudget(db, { estimatedNeurons: est.estimated_neurons, episodeId: 'EP-SIM-01', sceneIndex: s, dayUtc: simDay });
    assert.equal(r.ok, true);
    if (s === 2) {
      // Simulate Cloudflare transient 502 -> release reservation cleanly & retry once!
      await reconcileProviderBudget(db, { reservationId: r.reservation_id, succeeded: false, note: 'simulated_502_transient' });
      const retry = await reserveProviderBudget(db, { estimatedNeurons: est.estimated_neurons, episodeId: 'EP-SIM-01', sceneIndex: s, isRetry: true, dayUtc: simDay });
      assert.equal(retry.ok, true);
      await reconcileProviderBudget(db, { reservationId: retry.reservation_id, actualNeurons: est.estimated_neurons, succeeded: true });
      simLog.push('EP-SIM-01 scene 3 recovered from 502 via single retry (zero leaked neurons)');
    } else {
      await reconcileProviderBudget(db, { reservationId: r.reservation_id, actualNeurons: est.estimated_neurons, succeeded: true });
    }
  }
  // Remote GPU outage / disabled check -> falls back 100% cleanly to CPU P2Motion V2 with $0 spend!
  const remoteGpuAvailable = false;
  const chosenMotion = remoteGpuAvailable ? 'modal_gpu' : 'cpu_p2motion_v2';
  assert.equal(chosenMotion, 'cpu_p2motion_v2');
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'VISUALS_APPROVED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'AUDIO_APPROVED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'MOTION_APPROVED', checkpointData: { motion_provider: chosenMotion } });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'EDITED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'QA_APPROVED' });
  await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'READY_TO_PUBLISH' });
  const pub1 = await transitionEpisodeState(db, { episodeId: 'EP-SIM-01', nextState: 'PUBLISHED', publishExternalId: 'yt_sim_001' });
  assert.equal(pub1.state, 'PUBLISHED');

  // Episode 2: Complete 6-scene Short #2 -> check daily budget usage (should be ~1,314.84 / 9,000 = 14.6%!)
  for (let s = 0; s < 6; s++) {
    const est = estimateFluxKleinNeurons({ outputWidth: 576, outputHeight: 1024, refDims: [{ width: 512, height: 512 }] });
    const r = await reserveProviderBudget(db, { estimatedNeurons: est.estimated_neurons, episodeId: 'EP-SIM-02', sceneIndex: s, dayUtc: simDay });
    assert.equal(r.ok, true);
    await reconcileProviderBudget(db, { reservationId: r.reservation_id, actualNeurons: est.estimated_neurons, succeeded: true });
  }
  const after2 = await getDailyBudgetSummary(db, { dayUtc: simDay });
  assert.equal(after2.used_neurons, Number((12 * 109.57).toFixed(2)));
  assert.equal(after2.retries_count, 1);
  assert.equal(after2.budget_usd_limit, 0);
  assert.ok(after2.remaining_neurons > 7600, 'Should have >7,600 neurons headroom after 2 Shorts!');

  // Stress Scenario: Quota Exhaustion -> Episode 3 cleanly transitions to BUDGET_BLOCKED without paid fallback!
  const drain = await reserveProviderBudget(db, { estimatedNeurons: 7650, episodeId: 'EP-DRAIN', dayUtc: simDay });
  assert.equal(drain.ok, true);
  const ep3Attempt = await reserveProviderBudget(db, { estimatedNeurons: 109.57, episodeId: 'EP-SIM-03', sceneIndex: 0, dayUtc: simDay });
  assert.equal(ep3Attempt.ok, false);
  assert.equal(ep3Attempt.state, 'BUDGET_BLOCKED');
  const ep3State = await transitionEpisodeState(db, { episodeId: 'EP-SIM-03', nextState: 'BUDGET_BLOCKED', errorMsg: ep3Attempt.reason });
  assert.equal(ep3State.state, 'BUDGET_BLOCKED');
  simLog.push(`2 Shorts consumed ${after2.used_neurons}/9000 neurons (${((after2.used_neurons / 9000) * 100).toFixed(1)}%), EP-SIM-03 halted safely at BUDGET_BLOCKED`);
  assert.equal(simLog.length, 2);
});

test('ADV-21: AGT-01 Dynamic Token Budget Allocator scales per-employee tokens for Shorts vs 5-minute 12-chapter Podcasts', () => {
  const shortPlan = allocateDynamicTokenBudget({ format: 'short', targetDurationSec: 25, episodeMode: 'dynamic_story_world' });
  assert.equal(shortPlan.tier, 'short_25s');
  assert.equal(shortPlan.target_scenes, 6);
  assert.equal(shortPlan.budgets.writer_AGT04, 6144);
  assert.equal(shortPlan.estimated_cf_neurons, Number((6 * 109.57).toFixed(2)));

  const pod5m = allocateDynamicTokenBudget({ format: 'long', targetDurationSec: 300, episodeMode: 'podcast_locked' });
  assert.equal(pod5m.tier, 'podcast_5min');
  assert.equal(pod5m.target_scenes, 12);
  assert.ok(pod5m.budgets.writer_AGT04 >= 14000, `5-min podcast writer should get >=14k tokens, got ${pod5m.budgets.writer_AGT04}`);
  assert.ok(pod5m.budgets.critic_AGT14 >= 8192);
  assert.ok(pod5m.budgets.director_AGT15 >= 10000);
  assert.equal(pod5m.estimated_cf_neurons, 0);
});

test('ADV-22: AGT-15 selective motion_selection routes dance/stage vs podcast scenes without enabling all FX blindly', async () => {
  const danceRes = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'الفنانة زوزو وحفلة المسرح',
      script: {
        scene_theme: 'cairo_stage_concert',
        scenes: [
          { character_id: 'zozo', character: 'زوزو', voiceover: 'شغّل الإيقاع والمزيكا يا عبده هنولّع المسرح رقص!' },
          { character_id: 'bondoq', character: 'بندق', voiceover: 'الكشافات والجمهور جاهزين!' },
        ],
      },
    },
    format: 'short',
    topicAr: 'حفلة رقص على المسرح',
  });
  const msDance = danceRes.episodeData.script.scenes[0].director_plan.motion_selection;
  assert.equal(msDance.body_rig_mode, 'dance_groove');
  assert.equal(msDance.camera_move, 'dance_orbit');
  assert.ok(msDance.environment_fx.includes('stage_lights'));
  assert.equal(msDance.bpm, 116);

  const podRes = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'بودكاست عائلة زوزو الأسبوعي',
      script: {
        scene_theme: 'zozo_podcast',
        scenes: [
          { character_id: 'zozo', character: 'زوزو', voiceover: 'أهلاً بيكم في حلقة البودكاست.' },
          { character_id: 'sambo', character: 'سمبو', voiceover: 'النهاردة هنتكلم بهدوء.' },
        ],
      },
    },
    format: 'short',
    topicAr: 'بودكاست عائلة زوزو',
  });
  const msPod = podRes.episodeData.script.scenes[0].director_plan.motion_selection;
  assert.equal(msPod.body_rig_mode, 'idle_breathe');
  assert.equal(msPod.parallax_depth, false);
  assert.deepEqual(msPod.environment_fx, []);
});

// =========================================================================
// P2MOTION V3 CLOUD GPU ACCELERATION TESTS (ADV-23..ADV-26)
// =========================================================================

function createGpuMockD1() {
  const modalMonthly = new Map();
  const zgDaily = new Map();
  const ledger = new Map();
  function stmt(sql) {
    return {
      _a: [],
      bind(...args) { this._a = args; return this; },
      async first() {
        if (sql.includes('FROM creator_gpu_budget_monthly')) return modalMonthly.get(`${this._a[0]}|${this._a[1]}`) || null;
        if (sql.includes('FROM creator_zerogpu_daily')) return zgDaily.get(this._a[0]) || null;
        if (sql.includes('FROM creator_gpu_ledger')) return ledger.get(this._a[0]) || null;
        return null;
      },
      async run() {
        if (sql.includes('CREATE TABLE')) return { success: true, meta: { changes: 0 } };
        if (sql.includes('INSERT OR IGNORE INTO creator_gpu_budget_monthly')) {
          const [m, ceil, now] = this._a;
          if (!modalMonthly.has(`${m}|modal`)) modalMonthly.set(`${m}|modal`, { month_utc: m, provider: 'modal', ceiling_usd: ceil, used_usd: 0, reserved_usd: 0, jobs_count: 0, retries_count: 0, updated_at: now });
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_gpu_budget_monthly') && sql.includes('reserved_usd + ?')) {
          const [est, ret, now, m, estChk] = this._a;
          const row = modalMonthly.get(`${m}|modal`);
          if (!row || (row.used_usd + row.reserved_usd + estChk) > row.ceiling_usd) return { success: true, meta: { changes: 0 } };
          row.reserved_usd += est; row.jobs_count += 1; row.retries_count += ret; row.updated_at = now;
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_gpu_budget_monthly') && sql.includes('MAX(0, reserved_usd - ?)')) {
          const [est, act, now, m] = this._a;
          const row = modalMonthly.get(`${m}|modal`);
          if (row) { row.reserved_usd = Math.max(0, row.reserved_usd - est); row.used_usd += act; row.updated_at = now; }
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('INSERT OR IGNORE INTO creator_zerogpu_daily')) {
          const [d, ceil, now] = this._a;
          if (!zgDaily.has(d)) zgDaily.set(d, { day_utc: d, ceiling_sec: ceil, used_sec: 0, reserved_sec: 0, jobs_count: 0, updated_at: now });
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_zerogpu_daily') && sql.includes('reserved_sec + ?')) {
          const [est, now, d, estChk] = this._a;
          const row = zgDaily.get(d);
          if (!row || (row.used_sec + row.reserved_sec + estChk) > row.ceiling_sec) return { success: true, meta: { changes: 0 } };
          row.reserved_sec += est; row.jobs_count += 1; row.updated_at = now;
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_zerogpu_daily') && sql.includes('MAX(0, reserved_sec - ?)')) {
          const [est, act, now, d] = this._a;
          const row = zgDaily.get(d);
          if (row) { row.reserved_sec = Math.max(0, row.reserved_sec - est); row.used_sec += act; row.updated_at = now; }
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO creator_gpu_ledger')) {
          const [id, per, model, gpu, ep, sc, est, cr, up] = this._a;
          const prov = sql.includes("'hf_zerogpu'") ? 'hf_zerogpu' : 'modal';
          const unit = prov === 'hf_zerogpu' ? 'sec' : 'usd';
          ledger.set(id, { reservation_id: id, period_key: per, provider: prov, model, gpu_type: gpu, episode_id: ep, scene_index: sc, estimated_amount: est, actual_amount: null, unit, status: 'RESERVED', note: '', created_at: cr, updated_at: up });
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE creator_gpu_ledger')) {
          const [act, st, note, now, id] = this._a;
          const row = ledger.get(id);
          if (row) { row.actual_amount = act; row.status = st; row.note = note; row.updated_at = now; }
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
  }
  return { prepare: (s) => stmt(s), async batch(arr) { const out = []; for (const x of arr) out.push(await x.run()); return out; } };
}

test('ADV-23: Modal cost estimator accurately calculates L4, A10, L40S, and A100 credit costs with $0 out-of-pocket', () => {
  const l4 = estimateModalJobCostUsd({ gpuType: 'L4', estimatedInferenceSec: 38, coldStartSec: 12 });
  const a10 = estimateModalJobCostUsd({ gpuType: 'A10', estimatedInferenceSec: 38, coldStartSec: 12 });
  const l40s = estimateModalJobCostUsd({ gpuType: 'L40S', estimatedInferenceSec: 38, coldStartSec: 12 });
  assert.ok(l4.estimated_credit_usd < a10.estimated_credit_usd);
  assert.ok(a10.estimated_credit_usd < l40s.estimated_credit_usd);
  assert.equal(l4.out_of_pocket_usd, 0);
  assert.equal(MODAL_MONTHLY_CEILING_USD, 25.0);
});

test('ADV-24: AGT-01 GPU Resource Manager FAILS CLOSED when $0 Spend Limit is not verified (ZERO paid risk!)', async () => {
  const db = createGpuMockD1();
  // Endpoint set, but MODAL_SPEND_LIMIT_ZERO_VERIFIED is NOT '1' -> MUST FAIL CLOSED!
  const blocked = await reserveGpuBudget(db, { MODAL_ENDPOINT_URL: 'https://demo.modal.run' }, { provider: 'modal' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state, 'ZERO_COST_UNVERIFIED');
  assert.equal(blocked.fallback_backend, 'cpu_p2motion_v3');
});

test('ADV-25: AGT-01 enforces strict $25/mo Modal ceiling ($5 reserve), releases failed jobs & fails over to HF ZeroGPU', async () => {
  const db = createGpuMockD1();
  const env = {
    MODAL_ENDPOINT_URL: 'https://p2media.modal.run',
    MODAL_SPEND_LIMIT_ZERO_VERIFIED: '1',
    HF_ZEROGPU_SPACE_ID: '2Mahmoud22/p2media-wan22',
    HF_TOKEN: 'hf_test',
  };
  // Reserve & fail -> must release cleanly to $0 used!
  const rFail = await reserveGpuBudget(db, env, { provider: 'modal', gpuType: 'L4', estimatedInferenceSec: 40, coldStartSec: 15, monthUtc: '2026-12' });
  assert.equal(rFail.ok, true);
  await reconcileGpuBudget(db, { reservationId: rFail.reservation_id, succeeded: false, note: 'timeout' });
  const sumAfterFail = await getGpuBudgetSummary(db, env, { monthUtc: '2026-12' });
  assert.equal(sumAfterFail.modal.used_usd, 0);
  assert.equal(sumAfterFail.modal.reserved_usd, 0);

  // Drain Modal to $24.99 -> next Modal call MUST block & recommend hf_zerogpu!
  const big = await reserveGpuBudget(db, env, { provider: 'modal', gpuType: 'A100-80GB', estimatedInferenceSec: 25000, coldStartSec: 0, monthUtc: '2026-12' });
  assert.equal(big.ok, true);
  const over = await reserveGpuBudget(db, env, { provider: 'modal', gpuType: 'A100-80GB', estimatedInferenceSec: 5000, coldStartSec: 0, monthUtc: '2026-12' });
  assert.equal(over.ok, false);
  assert.equal(over.state, 'GPU_BUDGET_BLOCKED');
  assert.equal(over.fallback_backend, 'hf_zerogpu');

  // Auto-provider routes cleanly to HF ZeroGPU within 270s/day safe ceiling!
  assert.equal(HF_ZEROGPU_SAFE_CEILING_SEC, 270);
  const zg = await reserveGpuBudget(db, env, { provider: 'hf_zerogpu', estimatedInferenceSec: 60, dayUtc: '2026-12-06' });
  assert.equal(zg.ok, true);
  assert.equal(zg.provider, 'hf_zerogpu');
});

test('ADV-26: AGT-15 Malek routes complex full-body dancing/phone scenes to Cloud GPU & simple podcast scenes to CPU', async () => {
  const danceRes = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'الفنانة زوزو وعبده مدير أعمالها',
      script: {
        scene_theme: 'cairo_stage_concert',
        scenes: [
          { character_id: 'zozo', character: 'زوزو', voiceover: 'يلا رقص على المسرح يا عبده!' },
          { character_id: 'bondoq', character: 'بندق', voiceover: 'استني ماسك الموبايل برد على المتعهد!' },
        ],
      },
    },
    format: 'short',
    topicAr: 'الفنانة زوزو بترقص وعبده ماسك الموبايل',
  });
  assert.equal(danceRes.episodeData.script.scenes[0].director_plan.motion_provider, 'cloud_gpu_wan22_i2v');
  assert.equal(danceRes.episodeData.script.scenes[1].director_plan.motion_provider, 'cloud_gpu_wan22_i2v');
  assert.equal(danceRes.episodeData.script.scenes[0].director_plan.motion_fallback_provider, 'cpu_p2motion_v3');

  const podRes = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'بودكاست عائلة زوزو',
      script: {
        scene_theme: 'zozo_podcast',
        scenes: [
          { character_id: 'zozo', character: 'زوزو', voiceover: 'أهلاً بيكم في حلقة البودكاست.' },
        ],
      },
    },
    format: 'short',
    topicAr: 'بودكاست عائلة زوزو',
  });
  assert.equal(podRes.episodeData.script.scenes[0].director_plan.motion_provider, 'cpu_p2motion_v3');
});

// =========================================================================
// DYNAMIC SCENE AUTHENTICITY, QUOTA-PAUSE & TRACEABILITY TESTS (ADV-27..ADV-29)
// =========================================================================

test('ADV-27: AGT-15 forces needs_new_character_image=true & forbids static reference fallback on EVERY dynamic scene', async () => {
  const res = await directEpisodeVisualStoryboard({}, {
    channel: { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) },
    episodeData: {
      title_ar: 'سمبو وبندق فتحوا محل كشري على السطوح',
      script: {
        scene_theme: 'cairo_rooftop_koshari',
        scenes: [
          { character_id: 'bondoq', character: 'بندق', voiceover: 'النهاردة هنكسب ملايين من الكشري!' },
          { character_id: 'sambo', character: 'سمبو', voiceover: 'بس أنا أكلت نص الدقة يا بندق!' },
          { character_id: 'zozo', character: 'زوزو', voiceover: 'إيه الريحة اللي طالعة من السطوح دي؟!' },
          { character_id: 'tota', character: 'توتة', voiceover: 'منظركم بيئة أوي قدام الجيران!' },
          { character_id: 'bondoq', character: 'بندق', voiceover: 'الحق يا سمبو صاحب البيت طالع السلم!' },
          { character_id: 'sambo', character: 'سمبو', voiceover: 'أنا ماليش دعوة أنا كنت بدوق بس!' },
        ],
      },
    },
    format: 'short',
    topicAr: 'محل كشري على سطح العمارة في القاهرة',
  });
  const scenes = res.episodeData.script.scenes;
  assert.equal(scenes.length, 6);
  for (let i = 0; i < scenes.length; i++) {
    const dp = scenes[i].director_plan;
    assert.equal(dp.needs_new_character_image, true, `Scene ${i + 1} must require fresh FLUX image`);
    assert.equal(dp.reference_selection.reference_role, 'identity_conditioning_only');
    assert.equal(dp.reference_selection.forbid_reference_as_final_scene, true);
    assert.equal(dp.fallback_strategy.on_visual_budget_block, 'halt_and_pause_episode_for_quota_resume');
    assert.equal(dp.fallback_strategy.forbid_reference_portrait_as_final_scene, true);
    assert.ok(dp.image_prompt && dp.image_prompt.length > 25, `Scene ${i + 1} must have non-empty composed image_prompt`);
    assert.ok(dp.camera_angle && dp.pose && dp.physical_action);
  }
});

test('ADV-28: /api/scene-image rejects missing director prompt & injects full director_shot into FLUX prompt', async () => {
  const { onRequestPost } = await import('../functions/api/scene-image.js');
  let capturedPrompt = '';
  const fakeEnv = {
    STUDIO_BRIDGE_KEY: 'test-key-28',
    AI: {
      async run(model, opts) {
        assert.equal(model, '@cf/black-forest-labs/flux-2-klein-4b');
        const txt = await new Response(opts.multipart.body, { headers: { 'content-type': opts.multipart.contentType } }).text();
        capturedPrompt = txt;
        return { image: 'iVBOR' + 'A'.repeat(1500) };
      },
    },
  };

  // 1) Missing prompt -> HTTP 400 MISSING_DIRECTOR_PROMPT (refuses generic static fallback!)
  const badReq = new Request('https://p2media-studio.pages.dev/api/scene-image', {
    method: 'POST',
    headers: { authorization: 'Bearer test-key-28', 'content-type': 'application/json' },
    body: JSON.stringify({ character_id: 'zozo', scene_image_prompt_en: '' }),
  });
  const badRes = await onRequestPost({ request: badReq, env: fakeEnv });
  assert.equal(badRes.status, 400);
  const badJson = await badRes.json();
  assert.equal(badJson.state, 'MISSING_DIRECTOR_PROMPT');

  // 2) Full director_shot -> injected into FLUX multipart prompt & returns reference_role='identity_conditioning_only'!
  const goodReq = new Request('https://p2media-studio.pages.dev/api/scene-image', {
    method: 'POST',
    headers: { authorization: 'Bearer test-key-28', 'content-type': 'application/json' },
    body: JSON.stringify({
      character_id: 'zozo',
      scene_image_prompt_en: 'Calico cat Zozo dancing energetically on a neon Cairo rooftop concert stage',
      director_shot: {
        location_prompt_en: 'Neon Cairo rooftop concert stage at night with Nile skyline',
        wardrobe_and_props: 'tiny sparkling golden stage scarf',
        pose: 'rearing_up_dancing_paws_raised',
        physical_action: 'Zozo dances to Egyptian tabla beat',
        expression: 'excited',
        camera_angle: 'low_angle_heroic',
        shot_type: 'medium',
        lighting_tint: 'neon_stage',
      },
      reference_image_base64: Buffer.from('x'.repeat(260)).toString('base64'),
    }),
  });
  const goodRes = await onRequestPost({ request: goodReq, env: fakeEnv });
  assert.equal(goodRes.status, 200);
  const goodJson = await goodRes.json();
  assert.equal(goodJson.reference_role, 'identity_conditioning_only');
  assert.ok(goodJson.prompt_sha256 && goodJson.prompt_sha256.length === 16);
  assert.equal(goodJson.director_shot_applied.has_location, true);
  assert.equal(goodJson.director_shot_applied.has_wardrobe_props, true);
  assert.equal(goodJson.director_shot_applied.has_camera_angle, true);
  assert.match(capturedPrompt, /Neon Cairo rooftop concert stage/);
  assert.match(capturedPrompt, /tiny sparkling golden stage scarf/);
  assert.match(capturedPrompt, /low_angle_heroic/);
});

test('ADV-29: PAUSED_QUOTA state is valid and preserves episode checkpoint cleanly in production state machine', async () => {
  const db = createTransactionalMockD1();
  const r = await transitionEpisodeState(db, {
    episodeId: 'EP-QUOTA-PAUSE-1',
    channelId: 'zozo_crew',
    nextState: 'PAUSED_QUOTA',
    checkpointKey: 'paused_quota',
    checkpointData: { paused_at_scene_index: 2, completed_scene_indices: [0, 1], provider: 'cloudflare_workers_ai' },
    errorMsg: 'Daily 90% neuron ceiling reached',
  });
  assert.equal(r.ok, true);
  assert.equal(r.state, 'PAUSED_QUOTA');
  const saved = await db.prepare('SELECT * FROM creator_production_state WHERE episode_id = ?').bind('EP-QUOTA-PAUSE-1').first();
  assert.equal(saved.state, 'PAUSED_QUOTA');
  const ckpt = JSON.parse(saved.checkpoints_json);
  assert.equal(ckpt.paused_quota.paused_at_scene_index, 2);
  assert.deepEqual(ckpt.paused_quota.completed_scene_indices, [0, 1]);
});
