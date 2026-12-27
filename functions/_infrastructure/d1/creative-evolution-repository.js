/**
 * P2Media Clean Architecture — Creative Evolution D1 Tables & MAP-Elites Archive (Infrastructure)
 * ================================================================================================
 */

import {
  cairoNow,
} from '../../_creator-core.js';
import {
  createCorrelationId,
} from '../../_omega-foundation.js';
import {
  ensureOmegaPhase2Tables,
} from '../../_omega-collective-brain.js';
import { buildNicheCellKey } from "../../_domain/creative/creative-evolution-policies.js";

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
