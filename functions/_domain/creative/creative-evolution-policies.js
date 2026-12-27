/**
 * P2Media Clean Architecture — Creative Evolution Pure Genome, IP & Similarity Policies (Domain)
 * ===============================================================================================
 */

import { CREATOR_AGENTS_10, ZOZO_CANONICAL_CHARACTER_BIBLE } from "../media/creator-core-policies.js";
import { buildCharNgramVector } from "../knowledge/collective-brain-policies.js";

export const IP_CATEGORIES = Object.freeze([
  'original_character',
  'fictional_world',
  'comedy_format',
  'educational_format',
  'recurring_series',
  'storytelling_structure',
  'visual_technique',
]);
export const IP_CATEGORY_SET = new Set(IP_CATEGORIES);

export const BUSINESS_CATEGORIES = Object.freeze([
  'new_channel',
  'original_franchise',
  'customer_segment',
  'media_service',
  'licensing_opportunity',
  'production_cost_reduction',
]);
export const BUSINESS_CATEGORY_SET = new Set(BUSINESS_CATEGORIES);

export const CANONICAL_ZOZO_LOCKED = Object.freeze(
  Object.fromEntries(
    (ZOZO_CANONICAL_CHARACTER_BIBLE?.characters || []).map((c) => [
      String(c.id || '').toLowerCase(),
      { name_ar: c.name_ar, locked_voice: c.locked_voice, appearance_hint: String(c.appearance_en || '') },
    ]),
  ),
);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

export const REQUIRED_GENOME_FIELDS = Object.freeze([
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
export const MUTATION_POOLS = Object.freeze({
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

export function cosineSim(v1, v2) {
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


export function buildNicheCellKey(genome) {
  const ns = String(genome?.narrative_structure || 'default').trim().toLowerCase();
  const em = String(genome?.emotional_objective || 'default').trim().toLowerCase();
  const vi = String(genome?.visual_identity || 'default').trim().toLowerCase();
  return `${ns}|${em}|${vi}`;
}

