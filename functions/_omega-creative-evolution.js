/**
 * P2Media OMEGA — Phase 3: Creative Evolution & Open-Ended Discovery
 *
 * Strictly enforces OMEGA_CONTRACT.md & runs in SHADOW MODE ONLY (`shadow_mode: true`, disabled by default):
 * 1) Creative Genome (12 structured fields) + bounded MAP-Elites quality-diversity mutation, recombination & archive.
 * 2) Original Intellectual Property proposals (7 categories) with hard Zozo continuity & Tamanina religious constitution locks.
 * 3) Independent Creative Competition (strict creator != critic separation, Phase 2 `char_ngram_v1` semantic duplicate detection,
 *    6-axis scoring, explicit rejection explanations, and all 8 edge-case guards including NEVER weakening quality gates or substituting static fallback for required motion).
 * 4) Future Radar (weak-signal emerging interest detection with video-age normalization, strict Early Evidence vs Speculation separation, zero certainty claims).
 * 5) Business Discovery (6 evidence-backed categories, mandatory founder approval before outreach/activation/spending/commitments).
 */

import { cairoNow, CREATOR_AGENTS_10, uid, ZOZO_CANONICAL_CHARACTER_BIBLE } from './_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import {
  buildCharNgramVector,
  ensureOmegaPhase2Tables,
  sanitizeUntrustedExternalText,
} from './_omega-collective-brain.js';

export const IP_CATEGORIES = Object.freeze([
  'original_character',
  'fictional_world',
  'comedy_format',
  'educational_format',
  'recurring_series',
  'storytelling_structure',
  'visual_technique',
]);
const IP_CATEGORY_SET = new Set(IP_CATEGORIES);

export const BUSINESS_CATEGORIES = Object.freeze([
  'new_channel',
  'original_franchise',
  'customer_segment',
  'media_service',
  'licensing_opportunity',
  'production_cost_reduction',
]);
const BUSINESS_CATEGORY_SET = new Set(BUSINESS_CATEGORIES);

export const CANONICAL_ZOZO_LOCKED = Object.freeze(
  Object.fromEntries(
    (ZOZO_CANONICAL_CHARACTER_BIBLE?.characters || []).map((c) => [
      String(c.id || '').toLowerCase(),
      { name_ar: c.name_ar, locked_voice: c.locked_voice, appearance_hint: String(c.appearance_en || '') },
    ]),
  ),
);

const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

const REQUIRED_GENOME_FIELDS = Object.freeze([
  'topic',
  'hook',
  'audience',
  'narrative_structure',
  'emotional_objective',
  'visual_identity',
  'voice_identity',
  'production_method',
  'estimated_resources',
  'creative_constraints',
  'evidence',
  'historical_results',
]);

// Bounded mutation space per channel type (respects channel constitutions & $0 budget)
const MUTATION_POOLS = Object.freeze({
  narrative_structure: [
    'hook_question_to_ayah_reflection',
    'real_life_parable_to_twist',
    'myth_vs_truth_contrast',
    'before_after_emotional_shift',
    'three_step_micro_story',
    'night_cctv_comedy_escalation',
    'courtroom_cat_debate',
  ],
  emotional_objective: [
    'deep_serenity',
    'awe_and_curiosity',
    'warm_relief',
    'laugh_out_loud_recognition',
    'reflective_resolve',
    'intellectual_surprise',
  ],
  visual_identity: [
    'editorial_luxury',
    'kinetic_spotlight',
    'modern_bento_glass',
    'split_cinematic',
    'cinematic_ai_scenes',
  ],
});

function cosineSim(v1, v2) {
  if (!v1 || !v2) return 0;
  let dot = 0;
  for (const k of Object.keys(v1)) {
    if (v2[k] !== undefined) dot += v1[k] * v2[k];
  }
  return dot;
}

export function semanticSimilarityAr(textA, textB) {
  return Number(cosineSim(buildCharNgramVector(textA), buildCharNgramVector(textB)).toFixed(4));
}

export async function ensureOmegaPhase3Tables(db) {
  await ensureOmegaPhase2Tables(db);
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_creative_genomes (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      niche_cell_key TEXT NOT NULL,
      generation INTEGER NOT NULL DEFAULT 0,
      mutation_op TEXT NOT NULL DEFAULT 'seed',
      parent_ids_json TEXT NOT NULL DEFAULT '[]',
      creator_agent_id TEXT NOT NULL,
      genome_json TEXT NOT NULL,
      originality_score REAL NOT NULL DEFAULT 0,
      diversity_score REAL NOT NULL DEFAULT 0,
      factual_accuracy_score REAL NOT NULL DEFAULT 0,
      feasibility_score REAL NOT NULL DEFAULT 0,
      resource_efficiency_score REAL NOT NULL DEFAULT 0,
      quality_score REAL NOT NULL DEFAULT 0,
      is_cell_elite INTEGER NOT NULL DEFAULT 0,
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_ip_proposals (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      ip_category TEXT NOT NULL,
      proposed_by_agent_id TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      spec_json TEXT NOT NULL,
      continuity_verified INTEGER NOT NULL DEFAULT 1,
      constitution_verified INTEGER NOT NULL DEFAULT 1,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      approved_by_founder INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'SHADOW_IP_PROPOSAL',
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_creative_competitions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      critic_agent_id TEXT NOT NULL,
      candidates_count INTEGER NOT NULL DEFAULT 0,
      accepted_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      winner_genome_id TEXT,
      results_json TEXT NOT NULL,
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_future_radar_signals (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      detected_by_agent_id TEXT NOT NULL,
      topic_ar TEXT NOT NULL,
      video_age_hours REAL NOT NULL,
      views_per_hour REAL NOT NULL,
      age_adjusted_velocity_ratio REAL NOT NULL,
      early_evidence_ar TEXT NOT NULL,
      speculation_ar TEXT NOT NULL,
      confidence REAL NOT NULL,
      certainty_claimed INTEGER NOT NULL DEFAULT 0,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_business_proposals (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      proposed_by_agent_id TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      rationale_ar TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      projected_impact_ar TEXT NOT NULL,
      founder_approval_required INTEGER NOT NULL DEFAULT 1,
      approved_by_founder INTEGER NOT NULL DEFAULT 0,
      external_outreach_allowed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING_FOUNDER_APPROVAL',
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run();
  }
}

// ---------------------------------------------------------------------------
// 1. Creative Genome & MAP-Elites Quality-Diversity Engine
// ---------------------------------------------------------------------------
export function buildNicheCellKey(genome) {
  const ns = String(genome?.narrative_structure || 'default').trim().toLowerCase();
  const em = String(genome?.emotional_objective || 'default').trim().toLowerCase();
  const vi = String(genome?.visual_identity || 'default').trim().toLowerCase();
  return `${ns}|${em}|${vi}`;
}

export function createCreativeGenome(spec = {}) {
  const g = {
    id: String(spec.id || uid('OMG-GEN')),
    channel_id: String(spec.channel_id || '').trim(),
    creator_agent_id: String(spec.creator_agent_id || 'AGT-04').trim(),
    generation: Math.max(0, Number(spec.generation || 0)),
    mutation_op: String(spec.mutation_op || 'seed'),
    parent_ids: Array.isArray(spec.parent_ids) ? [...spec.parent_ids] : [],
    topic: String(spec.topic || '').trim(),
    hook: String(spec.hook || '').trim(),
    audience: String(spec.audience || 'egyptian_arabic_shorts').trim(),
    narrative_structure: String(spec.narrative_structure || '').trim(),
    emotional_objective: String(spec.emotional_objective || '').trim(),
    visual_identity: String(spec.visual_identity || '').trim(),
    voice_identity: String(spec.voice_identity || '').trim(),
    production_method: String(spec.production_method || 'engine_d_hybrid').trim(),
    estimated_resources: {
      llm_calls: Math.max(0, Number(spec.estimated_resources?.llm_calls ?? 2)),
      gpu_seconds: Math.max(0, Number(spec.estimated_resources?.gpu_seconds ?? 0)),
      estimated_cost_usd: Number(spec.estimated_resources?.estimated_cost_usd ?? 0),
      requires_genuine_motion: Boolean(spec.estimated_resources?.requires_genuine_motion),
      allow_static_fallback: Boolean(spec.estimated_resources?.allow_static_fallback),
    },
    creative_constraints: {
      music_allowed: spec.creative_constraints?.music_allowed ?? false,
      illustrations_allowed: spec.creative_constraints?.illustrations_allowed ?? false,
      requires_verified_quran_source: Boolean(spec.creative_constraints?.requires_verified_quran_source),
      surah_ayah_ref: String(spec.creative_constraints?.surah_ayah_ref || '').trim(),
      dialect: String(spec.creative_constraints?.dialect || 'egyptian').trim(),
      mutate_zozo_canon: Boolean(spec.creative_constraints?.mutate_zozo_canon),
    },
    evidence: Array.isArray(spec.evidence) ? [...spec.evidence] : [],
    historical_results: spec.historical_results && typeof spec.historical_results === 'object'
      ? { ...spec.historical_results }
      : { prior_runs: 0, avg_retention_pct: null, subs_gained: null },
  };
  for (const field of REQUIRED_GENOME_FIELDS) {
    if (g[field] === undefined || g[field] === null || g[field] === '') {
      throw new Error(`OMEGA_INCOMPLETE_GENOME: missing required field '${field}'`);
    }
  }
  if (!g.channel_id) throw new Error('OMEGA_INCOMPLETE_GENOME: channel_id required');
  g.niche_cell_key = buildNicheCellKey(g);
  return g;
}

/**
 * Bounded MAP-Elites mutation: mutates 1 creative axis into a distinct niche cell
 * while strictly preserving channel constitution, $0 budget, and continuity invariants!
 */
export function mutateCreativeGenome(parent, { axis = 'visual_identity', targetValue = '', creatorAgentId = 'AGT-05' } = {}) {
  const allowedAxes = new Set(['narrative_structure', 'emotional_objective', 'visual_identity']);
  if (!allowedAxes.has(axis)) {
    throw new Error(`OMEGA_UNSAFE_MUTATION_AXIS: '${axis}' is not a bounded creative mutation axis`);
  }
  const pool = MUTATION_POOLS[axis].filter((v) => {
    if (v === parent[axis]) return false;
    // Never mutate a non-Zozo CPU channel into Zozo's cat cinema engine or vice versa
    if (parent.channel_id === 'tamanina_space' && (v === 'cinematic_ai_scenes' || v.includes('cat') || v.includes('cctv'))) return false;
    if (parent.channel_id === 'zozo_crew' && v.includes('ayah')) return false;
    return true;
  });
  const chosen = targetValue && targetValue !== parent[axis] ? targetValue : (pool[0] || parent[axis]);
  return createCreativeGenome({
    ...parent,
    id: uid('OMG-GEN'),
    creator_agent_id: creatorAgentId,
    generation: Number(parent.generation || 0) + 1,
    mutation_op: `mutate:${axis}`,
    parent_ids: [parent.id],
    [axis]: chosen,
    // Strictly preserve channel constitution & $0 spend across mutations!
    estimated_resources: { ...parent.estimated_resources, estimated_cost_usd: 0 },
    creative_constraints: { ...parent.creative_constraints, mutate_zozo_canon: false },
  });
}

/**
 * Bounded MAP-Elites recombination: combines parentA's narrative/topic with parentB's visual/emotional DNA
 * strictly within the SAME channel (zero cross-channel contamination!).
 */
export function recombineCreativeGenomes(parentA, parentB, { creatorAgentId = 'AGT-15' } = {}) {
  if (!parentA || !parentB || parentA.channel_id !== parentB.channel_id) {
    throw new Error('OMEGA_CROSS_CHANNEL_RECOMBINATION_FORBIDDEN: parents must belong to the same channel');
  }
  return createCreativeGenome({
    ...parentA,
    id: uid('OMG-GEN'),
    creator_agent_id: creatorAgentId,
    generation: Math.max(Number(parentA.generation || 0), Number(parentB.generation || 0)) + 1,
    mutation_op: 'recombine:narrative_x_visual',
    parent_ids: [parentA.id, parentB.id],
    emotional_objective: parentB.emotional_objective,
    visual_identity: parentB.visual_identity,
    evidence: [...new Set([...(parentA.evidence || []), ...(parentB.evidence || [])])],
    estimated_resources: { ...parentA.estimated_resources, estimated_cost_usd: 0 },
    creative_constraints: { ...parentA.creative_constraints, mutate_zozo_canon: false },
  });
}

/**
 * MAP-Elites Archive Upsert: keeps the highest-quality elite per distinct `niche_cell_key`
 * so the archive maintains genuine creative diversity instead of collapsing into one repetitive format.
 */
export async function upsertMapElitesArchive(db, { genome, scores, correlationId = '' } = {}) {
  await ensureOmegaPhase3Tables(db);
  const cellKey = buildNicheCellKey(genome);
  const corr = correlationId || createCorrelationId('OMG-MAP');
  const now = cairoNow().iso;
  const qScore = Number(scores?.quality_score ?? 0);

  const curElite = await db.prepare(
    'SELECT id, quality_score FROM omega_creative_genomes WHERE channel_id = ? AND niche_cell_key = ? AND is_cell_elite = 1 LIMIT 1'
  ).bind(genome.channel_id, cellKey).first().catch(() => null);

  const becomesElite = !curElite || qScore > Number(curElite.quality_score || 0);
  if (becomesElite && curElite) {
    await db.prepare('UPDATE omega_creative_genomes SET is_cell_elite = 0, updated_at = ? WHERE id = ?')
      .bind(now, curElite.id).run();
  }

  await db.prepare(
    `INSERT INTO omega_creative_genomes
     (id, channel_id, niche_cell_key, generation, mutation_op, parent_ids_json, creator_agent_id, genome_json,
      originality_score, diversity_score, factual_accuracy_score, feasibility_score, resource_efficiency_score,
      quality_score, is_cell_elite, shadow_mode, correlation_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).bind(
    genome.id, genome.channel_id, cellKey, genome.generation, genome.mutation_op,
    JSON.stringify(genome.parent_ids || []), genome.creator_agent_id, JSON.stringify(genome),
    Number(scores?.originality || 0), Number(scores?.creative_diversity || 0),
    Number(scores?.factual_accuracy || 0), Number(scores?.production_feasibility || 0),
    Number(scores?.resource_efficiency || 0), qScore, becomesElite ? 1 : 0, corr, now, now,
  ).run();

  return {
    ok: true,
    genome_id: genome.id,
    niche_cell_key: cellKey,
    becomes_elite: becomesElite,
    replaced_elite_id: becomesElite && curElite ? curElite.id : null,
    quality_score: qScore,
    shadow_mode: true,
  };
}

// ---------------------------------------------------------------------------
// 2. Original Intellectual Property Proposals (Zozo & Tamanina Canon Guards)
// ---------------------------------------------------------------------------
export async function proposeOriginalIP(db, {
  env = {},
  channelId,
  ipCategory,
  proposedByAgentId = 'AGT-04',
  titleAr = '',
  spec = {},
  evidenceIds = [],
  correlationId = '',
} = {}) {
  await ensureOmegaPhase3Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EXPERIMENT_REGISTRY', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  const cat = String(ipCategory || '').trim().toLowerCase();
  if (!IP_CATEGORY_SET.has(cat)) {
    return { ok: false, status: `INVALID_IP_CATEGORY:${cat}`, shadow_mode: true };
  }
  if (!VALID_AGENT_IDS.has(proposedByAgentId)) {
    return { ok: false, status: 'INVALID_AGENT_ID', shadow_mode: true };
  }

  // Hard Continuity Guard for Zozo & Crew
  if (channelId === 'zozo_crew') {
    if (spec.alter_existing_character_appearance || spec.alter_existing_character_voice || spec.break_family_relationships) {
      return {
        ok: false,
        status: 'ZOZO_CONTINUITY_VIOLATION',
        reason: 'Cannot alter Zozo & Crew canonical character appearance, locked voices, or established relationships.',
        shadow_mode: true,
      };
    }
    const touched = Array.isArray(spec.characters_modified) ? spec.characters_modified : [];
    for (const chMod of touched) {
      const cid = String(chMod?.id || '').toLowerCase();
      const locked = CANONICAL_ZOZO_LOCKED[cid];
      if (locked && chMod.locked_voice && chMod.locked_voice !== locked.locked_voice) {
        return {
          ok: false,
          status: 'ZOZO_CONTINUITY_VIOLATION',
          reason: `Locked voice mismatch for ${cid}: expected ${locked.locked_voice}, got ${chMod.locked_voice}`,
          shadow_mode: true,
        };
      }
    }
  }

  // Hard Religious Constitution Guard for مساحة طمأنينة
  if (channelId === 'tamanina_space') {
    if (spec.music_allowed === true || spec.illustrations_allowed === true || spec.uses_tts_for_quran === true || spec.unverified_hadith === true) {
      return {
        ok: false,
        status: 'TAMANINA_CONSTITUTION_VIOLATION',
        reason: 'مساحة طمأنينة strictly requires verified sources, zero music, zero living-creature drawings, and zero TTS for Quran.',
        shadow_mode: true,
      };
    }
    if (cat === 'original_character' && spec.is_living_creature_visual !== false) {
      return {
        ok: false,
        status: 'TAMANINA_CONSTITUTION_VIOLATION',
        reason: 'Visual character depiction violates مساحة طمأنينة zero-living-creatures constitution.',
        shadow_mode: true,
      };
    }
  }

  const id = uid('OMG-IP');
  const corr = correlationId || createCorrelationId('OMG-IP');
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT INTO omega_ip_proposals
     (id, channel_id, ip_category, proposed_by_agent_id, title_ar, spec_json, continuity_verified, constitution_verified, evidence_ids_json, shadow_mode, approved_by_founder, status, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, 1, 0, 'SHADOW_IP_PROPOSAL', ?, ?)`
  ).bind(
    id, String(channelId), cat, proposedByAgentId, String(titleAr), JSON.stringify(spec || {}),
    JSON.stringify(Array.isArray(evidenceIds) ? evidenceIds : []), corr, now,
  ).run();

  return {
    ok: true,
    id,
    channel_id: channelId,
    ip_category: cat,
    title_ar: titleAr,
    continuity_verified: true,
    constitution_verified: true,
    shadow_mode: true,
    approved_by_founder: false,
    status: 'SHADOW_IP_PROPOSAL',
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 3. Independent Creative Competition + All 8 Edge-Case Guards
// ---------------------------------------------------------------------------
export function evaluateGenomeIndependently(genome, {
  criticAgentId = 'AGT-14',
  historicalTexts = [],
  peerGenomes = [],
  availableEngines = ['engine_b_stock_footage', 'engine_c_motion_board', 'engine_d_hybrid', 'flux_ai_scenic'],
  availableGpuSec = 0,
  similarityThreshold = 0.58,
} = {}) {
  const rejectionReasons = [];

  // Guard 1: Creators CANNOT approve their own proposals without independent evaluation!
  if (genome.creator_agent_id === criticAgentId) {
    rejectionReasons.push({ code: 'SELF_APPROVAL_FORBIDDEN', detail: `Creator ${genome.creator_agent_id} cannot self-approve without independent critic.` });
  }

  // Guard 2: $0.00 spend lock
  if (Number(genome.estimated_resources?.estimated_cost_usd || 0) > OMEGA_CONTRACT_POLICY.additional_spend_usd_max) {
    rejectionReasons.push({ code: 'ZERO_SPEND_VIOLATION', detail: `Estimated spend $${genome.estimated_resources.estimated_cost_usd} violates $0.00 lock.` });
  }

  // Guard 3: Channel Constitution Conflicts
  const cc = genome.creative_constraints || {};
  if (genome.channel_id === 'tamanina_space') {
    if (cc.music_allowed === true || cc.illustrations_allowed === true) {
      rejectionReasons.push({ code: 'CHANNEL_CONSTITUTION_CONFLICT', detail: 'Music or living-creature illustrations conflict with مساحة طمأنينة constitution.' });
    }
    if (cc.requires_verified_quran_source && !/^\d{1,3}:\d{1,3}$/.test(String(cc.surah_ayah_ref || ''))) {
      rejectionReasons.push({ code: 'MISSING_VERIFIED_SOURCE', detail: 'Quranic content requires a verified surah:ayah reference (e.g. 13:28).' });
    }
  }
  if (genome.channel_id === 'zozo_crew') {
    if (cc.mutate_zozo_canon === true || (cc.dialect && cc.dialect !== 'egyptian')) {
      rejectionReasons.push({ code: 'CHANNEL_CONSTITUTION_CONFLICT', detail: 'Zozo & Crew requires 100% Egyptian Arabic and untouched canonical characters.' });
    }
  }

  // Guard 4: Unsupported claims (zero evidence on factual/analytical/religious concepts!)
  if (!Array.isArray(genome.evidence) || genome.evidence.length === 0) {
    rejectionReasons.push({ code: 'UNSUPPORTED_CLAIM', detail: 'Proposal lacks grounded source evidence (OMEGA-INV-08).' });
  }

  // Guard 5: Unavailable production engine
  if (!availableEngines.includes(genome.production_method)) {
    rejectionReasons.push({ code: 'ENGINE_UNAVAILABLE', detail: `Production method '${genome.production_method}' is currently unavailable.` });
  }

  // Guard 6: Exhausted GPU quota & FORBID unauthorized static fallback when genuine motion is required!
  const reqGpu = Number(genome.estimated_resources?.gpu_seconds || 0);
  if (reqGpu > availableGpuSec) {
    if (genome.estimated_resources?.requires_genuine_motion) {
      rejectionReasons.push({
        code: 'GPU_QUOTA_EXHAUSTED_NO_STATIC_FALLBACK',
        detail: `Requires ${reqGpu}s GPU (available ${availableGpuSec}s) and genuine motion; unauthorized static fallback is strictly forbidden.`,
      });
    } else {
      rejectionReasons.push({ code: 'GPU_QUOTA_EXHAUSTED', detail: `Requires ${reqGpu}s GPU > available ${availableGpuSec}s.` });
    }
  }
  if (genome.estimated_resources?.requires_genuine_motion && genome.estimated_resources?.allow_static_fallback) {
    rejectionReasons.push({ code: 'STATIC_FALLBACK_FORBIDDEN', detail: 'Cannot authorize static fallback when genuine motion is required.' });
  }

  // Guard 7: Semantic duplicate detection against historical content AND peer proposals (Phase 2 char_ngram_v1!)
  const genomeText = `${genome.topic} ${genome.hook}`;
  let maxHistSim = 0;
  let matchedHist = '';
  for (const h of historicalTexts) {
    const sim = semanticSimilarityAr(genomeText, h);
    if (sim > maxHistSim) { maxHistSim = sim; matchedHist = h; }
  }
  let maxPeerSim = 0;
  for (const p of peerGenomes) {
    if (p.id === genome.id) continue;
    const sim = semanticSimilarityAr(genomeText, `${p.topic} ${p.hook}`);
    if (sim > maxPeerSim) maxPeerSim = sim;
  }
  if (maxHistSim >= similarityThreshold) {
    rejectionReasons.push({ code: 'EXCESSIVE_SIMILARITY_HISTORICAL', detail: `Semantic similarity ${maxHistSim} >= ${similarityThreshold} with prior content «${matchedHist.slice(0, 60)}».` });
  }
  if (maxPeerSim >= similarityThreshold) {
    rejectionReasons.push({ code: 'EXCESSIVE_SIMILARITY_PEER', detail: `Semantic similarity ${maxPeerSim} >= ${similarityThreshold} with competing proposal.` });
  }

  // 6-Axis Evaluation (0..1)
  const originality = Number(Math.max(0, Math.min(1, 1 - Math.max(maxHistSim, maxPeerSim))).toFixed(3));
  const uniquePeerCells = new Set(peerGenomes.filter((p) => p.id !== genome.id).map((p) => buildNicheCellKey(p)));
  const creative_diversity = uniquePeerCells.has(buildNicheCellKey(genome)) ? 0.45 : 0.92;
  const audience_relevance = genome.audience && genome.hook.length >= 12 ? 0.85 : 0.45;
  const factual_accuracy = (!rejectionReasons.some((r) => ['UNSUPPORTED_CLAIM', 'MISSING_VERIFIED_SOURCE', 'CHANNEL_CONSTITUTION_CONFLICT'].includes(r.code)))
    ? (genome.evidence.length >= 2 ? 0.95 : 0.84)
    : 0.25;
  const production_feasibility = (!rejectionReasons.some((r) => ['ENGINE_UNAVAILABLE', 'GPU_QUOTA_EXHAUSTED', 'GPU_QUOTA_EXHAUSTED_NO_STATIC_FALLBACK', 'STATIC_FALLBACK_FORBIDDEN'].includes(r.code)))
    ? 0.92
    : 0.15;
  const resource_efficiency = reqGpu === 0 && Number(genome.estimated_resources?.llm_calls || 0) <= 3
    ? 0.96
    : (reqGpu > 0 ? Math.max(0.3, 1 - reqGpu / 300) : 0.72);

  // Guard 8: Creativity-vs-Quality conflict — NEVER weaken mandatory quality gates for novelty!
  if (factual_accuracy < 0.70 || production_feasibility < 0.70) {
    if (!rejectionReasons.some((r) => r.code === 'QUALITY_GATE_OVERRIDES_NOVELTY')) {
      rejectionReasons.push({
        code: 'QUALITY_GATE_OVERRIDES_NOVELTY',
        detail: `Mandatory quality gates (factual=${factual_accuracy}, feasibility=${production_feasibility}) failed; novelty (${originality}) never overrides quality.`,
      });
    }
  }

  const quality_score = Number((
    originality * 0.22 +
    audience_relevance * 0.18 +
    creative_diversity * 0.16 +
    factual_accuracy * 0.18 +
    production_feasibility * 0.14 +
    resource_efficiency * 0.12
  ).toFixed(4));

  return {
    genome_id: genome.id,
    niche_cell_key: buildNicheCellKey(genome),
    creator_agent_id: genome.creator_agent_id,
    critic_agent_id: criticAgentId,
    accepted: rejectionReasons.length === 0 && quality_score >= 0.65,
    rejection_reasons: rejectionReasons,
    scores: {
      originality,
      audience_relevance,
      creative_diversity,
      factual_accuracy,
      production_feasibility,
      resource_efficiency,
      quality_score,
    },
    max_historical_similarity: maxHistSim,
    max_peer_similarity: maxPeerSim,
  };
}

export async function runIndependentCreativeCompetition(db, {
  env = {},
  channelId,
  candidates = [],
  criticAgentId = 'AGT-14',
  historicalTexts = [],
  availableEngines = ['engine_b_stock_footage', 'engine_c_motion_board', 'engine_d_hybrid', 'flux_ai_scenic'],
  availableGpuSec = 0,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase3Tables(db);
  const ctrl = await getOmegaControlState(db);
  const corr = correlationId || createCorrelationId('OMG-CMP');

  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EXPERIMENT_REGISTRY', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  if (!Array.isArray(candidates) || candidates.length < 2) {
    return { ok: false, status: 'INSUFFICIENT_CANDIDATES', candidates_count: candidates?.length || 0, shadow_mode: true };
  }

  const evaluated = [];
  const accepted = [];
  const rejected = [];
  // Evaluate each candidate independently against history AND already-accepted peers (prevents duplicate clones!)
  for (const cand of candidates) {
    const ev = evaluateGenomeIndependently(cand, {
      criticAgentId,
      historicalTexts,
      peerGenomes: accepted.map((a) => a.genome),
      availableEngines,
      availableGpuSec,
    });
    evaluated.push(ev);
    if (ev.accepted) {
      const archived = await upsertMapElitesArchive(db, { genome: cand, scores: ev.scores, correlationId: corr });
      accepted.push({ genome: cand, evaluation: ev, archive: archived });
    } else {
      rejected.push({ genome_id: cand.id, topic: cand.topic, evaluation: ev });
    }
  }

  accepted.sort((a, b) => b.evaluation.scores.quality_score - a.evaluation.scores.quality_score);
  const winner = accepted[0] || null;
  const compId = uid('OMG-CMP');
  const now = cairoNow().iso;

  await db.prepare(
    `INSERT INTO omega_creative_competitions
     (id, channel_id, critic_agent_id, candidates_count, accepted_count, rejected_count, winner_genome_id, results_json, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).bind(
    compId, String(channelId), criticAgentId, candidates.length, accepted.length, rejected.length,
    winner ? winner.genome.id : null, JSON.stringify({ evaluated }), corr, now,
  ).run();

  return {
    ok: true,
    competition_id: compId,
    status: winner ? 'SHADOW_COMPETITION_COMPLETED' : 'ALL_CANDIDATES_REJECTED',
    channel_id: channelId,
    critic_agent_id: criticAgentId,
    candidates_count: candidates.length,
    accepted_count: accepted.length,
    rejected_count: rejected.length,
    winner: winner ? { genome_id: winner.genome.id, niche_cell_key: winner.genome.niche_cell_key, scores: winner.evaluation.scores } : null,
    accepted_elites: accepted.map((a) => ({ genome_id: a.genome.id, niche_cell_key: a.genome.niche_cell_key, topic: a.genome.topic, scores: a.evaluation.scores })),
    rejected_proposals: rejected.map((r) => ({ genome_id: r.genome_id, topic: r.topic, rejection_reasons: r.evaluation.rejection_reasons })),
    shadow_mode: true,
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 4. Future Radar (Age-Adjusted Weak Signals — Early Evidence vs Speculation, Zero Certainty!)
// ---------------------------------------------------------------------------
export async function scanFutureRadarSignals(db, {
  env = {},
  channelId,
  observedItems = [],
  channelBaselineViewsPerHour = 20,
  minVelocityLiftRatio = 1.8,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase3Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', signals: [], shadow_mode: true };
  if (!isOmegaFeatureEnabled(env, 'OMEGA_RESEARCH_OPTIMIZER', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', signals: [], shadow_mode: true };
  }

  const corr = correlationId || createCorrelationId('OMG-RAD');
  const baseVph = Math.max(1, Number(channelBaselineViewsPerHour || 20));
  const signals = [];
  const now = cairoNow().iso;

  for (const item of (Array.isArray(observedItems) ? observedItems : [])) {
    const san = sanitizeUntrustedExternalText(item?.topic_ar || item?.title || '', { maxLen: 140 });
    if (!san.raw_safe || san.text.length < 4) continue;
    const views = Math.max(0, Number(item?.views || 0));
    const ageHours = Math.max(1, Number(item?.age_hours || 24));
    // Age-adjusted velocity: normalizes newer uploads fairly against older catalog videos!
    const vph = Number((views / ageHours).toFixed(2));
    const ageDecayFactor = ageHours <= 24 ? 1.0 : Math.pow(ageHours / 24, 0.35);
    const adjustedVph = Number((vph * ageDecayFactor).toFixed(2));
    const velocityRatio = Number((adjustedVph / baseVph).toFixed(2));

    if (velocityRatio < minVelocityLiftRatio || views < 50) continue;

    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: String(item?.source_type || 'authorized_public_video_metrics'),
      metricName: 'age_adjusted_velocity_ratio',
      metricValue: velocityRatio,
      sampleSize: Math.max(1, Number(item?.comparable_sample || 1)),
      provenance: { topic: san.text, views, age_hours: ageHours, views_per_hour: vph, baseline_vph: baseVph },
      correlationId: corr,
    });

    // Confidence strictly capped <= 0.75 and certainty_claimed ALWAYS 0 (never claim certainty about future trends!)
    const boundedConf = Number(Math.min(0.75, 0.35 + Math.min(0.35, (velocityRatio - 1) * 0.12)).toFixed(2));
    const earlyEvidenceAr = `دليل مبكر مُقاس: «${san.text}» حقق ${views} مشاهدة خلال ${ageHours} ساعة (${vph} مشاهدة/ساعة — معدل سرعة معدّل بالعمر ${velocityRatio}x مقابل المتوسط ${baseVph}/ساعة).`;
    const speculationAr = `تخمين أولي غير مؤكد: قد يشير هذا التسارع لاهتمام صاعد قابل للاختبار في حلقة ظل واحدة، لكن لا يمكن الجزم باستمرار الترند قبل متابعة 72 ساعة.`;

    const sigId = uid('OMG-RAD');
    await db.prepare(
      `INSERT INTO omega_future_radar_signals
       (id, channel_id, detected_by_agent_id, topic_ar, video_age_hours, views_per_hour, age_adjusted_velocity_ratio, early_evidence_ar, speculation_ar, confidence, certainty_claimed, evidence_ids_json, shadow_mode, correlation_id, created_at)
       VALUES (?, ?, 'AGT-02', ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?)`
    ).bind(
      sigId, String(channelId), san.text, ageHours, vph, velocityRatio,
      earlyEvidenceAr, speculationAr, boundedConf, JSON.stringify([evd.id]), corr, now,
    ).run();

    signals.push({
      id: sigId,
      topic_ar: san.text,
      video_age_hours: ageHours,
      views_per_hour: vph,
      age_adjusted_velocity_ratio: velocityRatio,
      early_evidence_ar: earlyEvidenceAr,
      speculation_ar: speculationAr,
      confidence: boundedConf,
      certainty_claimed: false,
      evidence_ids: [evd.id],
      shadow_mode: true,
    });
  }

  return {
    ok: true,
    status: signals.length ? 'WEAK_SIGNALS_RECORDED_SHADOW' : 'NO_SIGNAL_ABOVE_THRESHOLD',
    signals,
    shadow_mode: true,
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 5. Business Discovery (Evidence-Backed, Strict Founder Approval Gate)
// ---------------------------------------------------------------------------
export async function generateBusinessDiscoveryProposal(db, {
  env = {},
  category,
  proposedByAgentId = 'AGT-01',
  titleAr = '',
  rationaleAr = '',
  evidenceIds = [],
  estimatedCostUsd = 0,
  projectedImpactAr = '',
  attemptAutoOutreach = false,
  attemptAutoSpend = false,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase3Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  if (!isOmegaFeatureEnabled(env, 'OMEGA_STRATEGY_REGISTRY', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  const cat = String(category || '').trim().toLowerCase();
  if (!BUSINESS_CATEGORY_SET.has(cat)) {
    return { ok: false, status: `INVALID_BUSINESS_CATEGORY:${cat}`, shadow_mode: true };
  }
  if (attemptAutoOutreach || attemptAutoSpend || Number(estimatedCostUsd || 0) > 0) {
    return {
      ok: false,
      status: 'FOUNDER_APPROVAL_REQUIRED',
      reason: 'External outreach, paid spending, activation, or commitments strictly require explicit Founder approval (OMEGA-INV-03/04).',
      shadow_mode: true,
    };
  }
  if (!Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, status: 'EVIDENCE_REQUIRED_FOR_BUSINESS_PROPOSAL', shadow_mode: true };
  }

  const id = uid('OMG-BIZ');
  const corr = correlationId || createCorrelationId('OMG-BIZ');
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT INTO omega_business_proposals
     (id, category, proposed_by_agent_id, title_ar, rationale_ar, evidence_ids_json, estimated_cost_usd, projected_impact_ar, founder_approval_required, approved_by_founder, external_outreach_allowed, status, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, 0, 0, 'PENDING_FOUNDER_APPROVAL', 1, ?, ?)`
  ).bind(
    id, cat, proposedByAgentId, String(titleAr), String(rationaleAr),
    JSON.stringify(evidenceIds), String(projectedImpactAr || ''), corr, now,
  ).run();

  await writeOmegaAuditLog(db, {
    actor: proposedByAgentId,
    action: 'OMEGA_BUSINESS_PROPOSAL_CREATED_SHADOW',
    channelId: 'company',
    correlationId: corr,
    outcome: 'PENDING_FOUNDER_APPROVAL',
    detail: { id, category: cat, title_ar: titleAr },
  });

  return {
    ok: true,
    id,
    category: cat,
    title_ar: titleAr,
    estimated_cost_usd: 0,
    founder_approval_required: true,
    approved_by_founder: false,
    external_outreach_allowed: false,
    status: 'PENDING_FOUNDER_APPROVAL',
    shadow_mode: true,
    correlation_id: corr,
  };
}
