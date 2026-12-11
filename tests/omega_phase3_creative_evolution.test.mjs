import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildNicheCellKey,
  createCreativeGenome,
  ensureOmegaPhase3Tables,
  evaluateGenomeIndependently,
  generateBusinessDiscoveryProposal,
  mutateCreativeGenome,
  proposeOriginalIP,
  recombineCreativeGenomes,
  runIndependentCreativeCompetition,
  scanFutureRadarSignals,
  upsertMapElitesArchive,
} from '../functions/_omega-creative-evolution.js';

function createPhase3MockD1() {
  const state = {
    control: null,
    evidence: [],
    audit: [],
    genomes: [],
    ipProposals: [],
    competitions: [],
    radarSignals: [],
    businessProposals: [],
  };
  function prepare(sql) {
    const q = String(sql || '').replace(/\s+/g, ' ').trim();
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async run() {
        const a = this._args;
        if (/^CREATE (TABLE|INDEX)/i.test(q)) return { success: true };
        if (q.startsWith('INSERT OR IGNORE INTO omega_control_state')) {
          if (!state.control) {
            state.control = { id: 'global', omega_enabled: 0, kill_switch_active: 0, kill_epoch: 0, kill_reason: '', killed_by: '', killed_at: null, global_llm_daily_cap: a[0], per_channel_llm_daily_cap: a[1], updated_at: a[2] };
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_audit_log')) { state.audit.push(a); return { success: true }; }
        if (q.startsWith('INSERT INTO omega_evidence_ledger')) { state.evidence.push({ id: a[0], channel_id: a[1], metric_name: a[4], metric_value: a[5] }); return { success: true }; }
        if (q.startsWith('UPDATE omega_creative_genomes SET is_cell_elite = 0')) {
          const row = state.genomes.find((g) => g.id === a[1]);
          if (row) row.is_cell_elite = 0;
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_creative_genomes')) {
          state.genomes.push({ id: a[0], channel_id: a[1], niche_cell_key: a[2], generation: a[3], mutation_op: a[4], quality_score: a[13], is_cell_elite: a[14], shadow_mode: 1 });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_ip_proposals')) {
          state.ipProposals.push({ id: a[0], channel_id: a[1], ip_category: a[2], title_ar: a[4], shadow_mode: 1, approved_by_founder: 0 });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_creative_competitions')) {
          state.competitions.push({ id: a[0], channel_id: a[1], critic_agent_id: a[2], candidates_count: a[3], accepted_count: a[4], rejected_count: a[5], winner_genome_id: a[6] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_future_radar_signals')) {
          state.radarSignals.push({ id: a[0], channel_id: a[1], topic_ar: a[2], age_adjusted_velocity_ratio: a[5], confidence: a[8], certainty_claimed: 0 });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_business_proposals')) {
          state.businessProposals.push({ id: a[0], category: a[1], title_ar: a[3], founder_approval_required: 1, approved_by_founder: 0, external_outreach_allowed: 0 });
          return { success: true };
        }
        return { success: true };
      },
      async first() {
        const a = this._args;
        if (q.includes('FROM omega_evidence_ledger WHERE id = ? AND channel_id = ?')) {
          return state.evidence.find(e => e.id === a[0] && e.channel_id === a[1]
            && e.source_type === 'youtube_public_cumulative_view_snapshot' && e.metric_name === 'cumulative_views_since_publication') || null;
        }
        if (q.includes("FROM omega_control_state WHERE id = 'global'")) return state.control;
        if (q.includes('FROM omega_creative_genomes WHERE channel_id = ? AND niche_cell_key = ?')) {
          return state.genomes.find((g) => g.channel_id === a[0] && g.niche_cell_key === a[1] && g.is_cell_elite === 1) || null;
        }
        return null;
      },
      async all() { return { results: [] }; },
    };
  }
  return { prepare, _state: state };
}

test('OMEGA Phase 3 Gate #1: Creative Genome + Bounded MAP-Elites Mutation, Recombination & Diverse Archive', async () => {
  const db = createPhase3MockD1();
  await ensureOmegaPhase3Tables(db);

  const g1 = createCreativeGenome({
    channel_id: 'tamanina_space', creator_agent_id: 'AGT-04',
    topic: 'ليه الفجر في برد الشتاء بيغيّر يومك كله؟',
    hook: 'عشر دقايق قبل الشروق هتغيّر نفسيتك للأبد',
    audience: 'egyptian_arabic_shorts', narrative_structure: 'before_after_emotional_shift',
    emotional_objective: 'warm_relief', visual_identity: 'editorial_luxury', voice_identity: 'Charon',
    production_method: 'engine_d_hybrid',
    estimated_resources: { llm_calls: 2, gpu_seconds: 0, estimated_cost_usd: 0 },
    creative_constraints: { music_allowed: false, illustrations_allowed: false, requires_verified_quran_source: true, surah_ayah_ref: '17:78' },
    evidence: ['OMG-EVD-1'],
  });
  const g2 = mutateCreativeGenome(g1, { axis: 'visual_identity', targetValue: 'kinetic_spotlight', creatorAgentId: 'AGT-05' });
  assert.notEqual(buildNicheCellKey(g1), buildNicheCellKey(g2));
  assert.equal(g2.generation, 1);
  assert.equal(g2.estimated_resources.estimated_cost_usd, 0);

  const g3 = recombineCreativeGenomes(g1, g2, { creatorAgentId: 'AGT-15' });
  assert.equal(g3.parent_ids.length, 2);

  // Cross-channel recombination strictly forbidden!
  const zozoG = createCreativeGenome({
    channel_id: 'zozo_crew', creator_agent_id: 'AGT-12',
    topic: 'سمبو بيسرق التونة الفجر', hook: 'كاميرا الباب قفشت سمبو!',
    audience: 'egyptian_comedy', narrative_structure: 'night_cctv_comedy_escalation',
    emotional_objective: 'laugh_out_loud_recognition', visual_identity: 'cinematic_ai_scenes', voice_identity: 'Puck',
    production_method: 'cinematic_ai_scenes',
    estimated_resources: { llm_calls: 2, gpu_seconds: 60, estimated_cost_usd: 0, requires_genuine_motion: true },
    creative_constraints: { dialect: 'egyptian' }, evidence: ['EVD-Z1'],
  });
  assert.throws(() => recombineCreativeGenomes(g1, zozoG), /OMEGA_CROSS_CHANNEL_RECOMBINATION_FORBIDDEN/);

  // MAP-Elites preserves distinct elites across distinct cells AND upgrades elite inside same cell
  const r1 = await upsertMapElitesArchive(db, { genome: g1, scores: { quality_score: 0.78 } });
  const r2 = await upsertMapElitesArchive(db, { genome: g2, scores: { quality_score: 0.86 } });
  assert.equal(r1.becomes_elite, true);
  assert.equal(r2.becomes_elite, true);
  assert.equal(db._state.genomes.filter((x) => x.is_cell_elite === 1).length, 2, 'Two distinct MAP-Elites cells both kept as elites!');
});

test('OMEGA Phase 3 Gate #2: Original IP preserves Zozo canonical continuity & Tamanina religious constitution (shadow-only)', async () => {
  const db = createPhase3MockD1();
  const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' };

  // Disabled by default when env={}
  const off = await proposeOriginalIP(db, { env: {}, channelId: 'zozo_crew', ipCategory: 'comedy_format', titleAr: 'test' });
  assert.equal(off.status, 'DISABLED_BY_FEATURE_FLAG');

  // Zozo canon violation (changing Sambo's voice or appearance) MUST be blocked!
  const badZozo = await proposeOriginalIP(db, {
    env, channelId: 'zozo_crew', ipCategory: 'comedy_format', titleAr: 'تغيير صوت سمبو',
    spec: { characters_modified: [{ id: 'sambo', locked_voice: 'Charon' }] },
  });
  assert.equal(badZozo.ok, false);
  assert.equal(badZozo.status, 'ZOZO_CONTINUITY_VIOLATION');

  // Valid Zozo recurring comedy format preserving all 4 canonical cats -> accepted in shadow mode!
  const okZozo = await proposeOriginalIP(db, {
    env, channelId: 'zozo_crew', ipCategory: 'recurring_series', proposedByAgentId: 'AGT-12',
    titleAr: 'سلسلة محكمة التلاجة الليلية', spec: { preserves_4_canonical_cats: true }, evidenceIds: ['EVD-Z5'],
  });
  assert.equal(okZozo.ok, true);
  assert.equal(okZozo.shadow_mode, true);
  assert.equal(okZozo.approved_by_founder, false);

  // Tamanina constitution violations (music / living-creature character / TTS for Quran) MUST be blocked!
  const badTam = await proposeOriginalIP(db, {
    env, channelId: 'tamanina_space', ipCategory: 'original_character', titleAr: 'شخصية كرتونية',
    spec: { is_living_creature_visual: true },
  });
  assert.equal(badTam.ok, false);
  assert.equal(badTam.status, 'TAMANINA_CONSTITUTION_VIOLATION');

  // Valid Tamanina visual technique & recurring educational series -> accepted in shadow mode!
  const okTam = await proposeOriginalIP(db, {
    env, channelId: 'tamanina_space', ipCategory: 'visual_technique', proposedByAgentId: 'AGT-05',
    titleAr: 'سلسلة تأملات الفجر بالخط الهندسي المتحرك',
    spec: { music_allowed: false, illustrations_allowed: false, verified_quran_only: true },
    evidenceIds: ['EVD-T3'],
  });
  assert.equal(okTam.ok, true);
  assert.equal(okTam.constitution_verified, true);
});

test('OMEGA Phase 3 Gate #3: Independent Creative Competition enforces no self-approval & handles ALL 8 required edge cases without weakening quality gates', async () => {
  const db = createPhase3MockD1();
  const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' };

  // Edge Case 1: Insufficient ideas (< 2)
  const insuf = await runIndependentCreativeCompetition(db, { env, channelId: 'tamanina_space', candidates: [] });
  assert.equal(insuf.status, 'INSUFFICIENT_CANDIDATES');

  const baseValid = createCreativeGenome({
    id: 'V1', channel_id: 'tamanina_space', creator_agent_id: 'AGT-04',
    topic: 'تأملات الفجر في سورة الضحى وسكينة القلب في الشتاء',
    hook: 'لو حسيت إن اليوم تقيل اسمع المواساة دي في سورة الضحى',
    audience: 'egyptian_arabic_shorts', narrative_structure: 'before_after_emotional_shift',
    emotional_objective: 'warm_relief', visual_identity: 'kinetic_spotlight', voice_identity: 'Charon',
    production_method: 'engine_d_hybrid',
    estimated_resources: { llm_calls: 2, gpu_seconds: 0, estimated_cost_usd: 0 },
    creative_constraints: { music_allowed: false, illustrations_allowed: false, requires_verified_quran_source: true, surah_ayah_ref: '93:3' },
    evidence: ['OMG-EVD-1', 'OMG-EVD-2'],
  });

  // Edge Case 2: Self-approval forbidden!
  const selfEval = evaluateGenomeIndependently(baseValid, { criticAgentId: 'AGT-04' });
  assert.equal(selfEval.accepted, false);
  assert.ok(selfEval.rejection_reasons.some((r) => r.code === 'SELF_APPROVAL_FORBIDDEN'));

  // Edge Case 3: Excessive similarity against history
  const dupEval = evaluateGenomeIndependently(baseValid, {
    criticAgentId: 'AGT-14',
    historicalTexts: ['تأملات الفجر في سورة الضحى وسكينة القلب في الشتاء'],
  });
  assert.equal(dupEval.accepted, false);
  assert.ok(dupEval.rejection_reasons.some((r) => r.code === 'EXCESSIVE_SIMILARITY_HISTORICAL'));

  // Edge Case 4: Unsupported claims
  const unsup = createCreativeGenome({ ...baseValid, id: 'BAD-UNSUP', evidence: [] });
  const unsupEv = evaluateGenomeIndependently(unsup, { criticAgentId: 'AGT-14' });
  assert.equal(unsupEv.accepted, false);
  assert.ok(unsupEv.rejection_reasons.some((r) => r.code === 'UNSUPPORTED_CLAIM'));

  // Edge Case 5: Conflicting channel rules & Missing verified Quran source
  const noRef = createCreativeGenome({
    ...baseValid, id: 'BAD-NOREF',
    creative_constraints: { music_allowed: false, illustrations_allowed: false, requires_verified_quran_source: true, surah_ayah_ref: '' },
  });
  assert.ok(evaluateGenomeIndependently(noRef, { criticAgentId: 'AGT-14' }).rejection_reasons.some((r) => r.code === 'MISSING_VERIFIED_SOURCE'));

  // Edge Case 6: Unavailable production engine
  const unavail = evaluateGenomeIndependently(baseValid, { criticAgentId: 'AGT-14', availableEngines: ['engine_c_motion_board'] });
  assert.ok(unavail.rejection_reasons.some((r) => r.code === 'ENGINE_UNAVAILABLE'));

  // Edge Case 7: Exhausted GPU quota + NEVER allow unauthorized static fallback when genuine motion is required!
  const gpuNeeded = createCreativeGenome({
    ...baseValid, id: 'BAD-GPU', channel_id: 'zozo_crew', production_method: 'cinematic_ai_scenes',
    estimated_resources: { llm_calls: 2, gpu_seconds: 120, estimated_cost_usd: 0, requires_genuine_motion: true, allow_static_fallback: true },
    creative_constraints: { dialect: 'egyptian' },
  });
  const gpuEv = evaluateGenomeIndependently(gpuNeeded, { criticAgentId: 'AGT-14', availableEngines: ['cinematic_ai_scenes'], availableGpuSec: 0 });
  assert.equal(gpuEv.accepted, false);
  assert.ok(gpuEv.rejection_reasons.some((r) => r.code === 'GPU_QUOTA_EXHAUSTED_NO_STATIC_FALLBACK'));
  assert.ok(gpuEv.rejection_reasons.some((r) => r.code === 'STATIC_FALLBACK_FORBIDDEN'));

  // Full competition run records shadow winner + detailed rejections!
  const comp = await runIndependentCreativeCompetition(db, {
    env, channelId: 'tamanina_space', criticAgentId: 'AGT-14',
    candidates: [
      baseValid,
      createCreativeGenome({
        ...baseValid, id: 'V2', creator_agent_id: 'AGT-05',
        topic: 'صوت المطر في الليل وكيف يهدئ القلق والضغط النفسي',
        hook: 'ليه أول ما السما بتمطر قلبك بيحس براحة غريبة؟',
        narrative_structure: 'myth_vs_truth_contrast', visual_identity: 'split_cinematic',
      }),
      unsup,
    ],
  });
  assert.equal(comp.ok, true);
  assert.equal(comp.accepted_count, 2);
  assert.equal(comp.rejected_count, 1);
  assert.equal(comp.shadow_mode, true);
});

test('OMEGA Phase 3 Gate #4: Future Radar age-adjusts velocity without claiming certainty & Business Discovery enforces Founder approval', async () => {
  const db = createPhase3MockD1();
  const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true', P2MEDIA_FF_OMEGA_STRATEGY_REGISTRY: 'true' };

  for (const [i,views,channel,day] of [[0,400,'tamanina_space','01'],[1,80,'tamanina_space','01'],
    [2,80,'tamanina_space','01'],[3,800,'tamanina_space','31'],[4,800,'other_channel','01']]) {
    db._state.evidence.push({id:`OBS-${i}`,channel_id:channel,metric_value:views,
      source_type:'youtube_public_cumulative_view_snapshot',metric_name:'cumulative_views_since_publication',
      measured_at:'2026-01-01T04:00:00Z',provenance_json:JSON.stringify({video_id:`aaaaaaaaaa${i}`,
        format:'short',title_ar:`فكرة تعليمية للمراجعة ${i}`,published_at:day==='31'?'2025-12-31T00:00:00Z':'2026-01-01T00:00:00Z'})});
  }
  const obs = observationEvidenceIds => scanFutureRadarSignals(db,{env,channelId:'tamanina_space',
    observationEvidenceIds,channelBaselineViewsPerHour:20,observedItems:[{views:9000,age_hours:1}]});
  for (const ids of [[],['OBS-0','OBS-1','OBS-3'],['OBS-0','OBS-1','OBS-4']]) {
    assert.equal((await obs(ids)).status,'MATCHED_RADAR_OBSERVATIONS_UNAVAILABLE');
  }
  const rad=await obs(['OBS-0','OBS-1','OBS-2']);
  assert.equal(rad.signals.length,1);
  assert.equal(rad.signals[0].age_adjusted_velocity_ratio,5);
  assert.equal(rad.signals[0].video_age_hours,4);
  assert.equal(rad.signals[0].confidence,null);
  assert.equal(rad.signals[0].certainty_claimed,false);

  // Business Discovery: auto-outreach or spending MUST be rejected without founder approval!
  const badBiz = await generateBusinessDiscoveryProposal(db, {
    env, category: 'media_service', titleAr: 'خدمة إنتاج للوكالات', rationaleAr: 'تكلفة أقل 98%',
    evidenceIds: ['OMG-EVD-1'], attemptAutoOutreach: true,
  });
  assert.equal(badBiz.ok, false);
  assert.equal(badBiz.status, 'FOUNDER_APPROVAL_REQUIRED');

  const okBiz = await generateBusinessDiscoveryProposal(db, {
    env, category: 'production_cost_reduction', proposedByAgentId: 'AGT-01',
    titleAr: 'توسيع محرك CPU بدون GPU للقنوات التثقيفية',
    rationaleAr: 'إثبات تشغيل مساحة طمأنينة بـ 0 ثانية GPU وتكلفة 0 دولار',
    evidenceIds: ['OMG-EVD-RUN56'], projectedImpactAr: 'خفض تكلفة الإنتاج > 98% عند التوسع',
  });
  assert.equal(okBiz.ok, true);
  assert.equal(okBiz.founder_approval_required, true);
  assert.equal(okBiz.approved_by_founder, false);
  assert.equal(okBiz.external_outreach_allowed, false);
  assert.equal(okBiz.status, 'PENDING_FOUNDER_APPROVAL');
});
