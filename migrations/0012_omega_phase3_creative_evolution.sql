-- P2Media OMEGA — Phase 3 Creative Evolution & Open-Ended Discovery Additive Migration (0012)
-- STRICT CONTRACT (OMEGA-INV-05):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - All creative selections, IP proposals, radar signals, and business proposals remain strictly SHADOW MODE (`shadow_mode = 1`).

CREATE TABLE IF NOT EXISTS omega_creative_genomes (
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
);
CREATE INDEX IF NOT EXISTS idx_omega_genome_cell ON omega_creative_genomes(channel_id, niche_cell_key, is_cell_elite);

CREATE TABLE IF NOT EXISTS omega_ip_proposals (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  ip_category TEXT NOT NULL,          -- original_character | fictional_world | comedy_format | educational_format | recurring_series | storytelling_structure | visual_technique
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
);
CREATE INDEX IF NOT EXISTS idx_omega_ip_ch ON omega_ip_proposals(channel_id, ip_category, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_creative_competitions (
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
);
CREATE INDEX IF NOT EXISTS idx_omega_comp_ch ON omega_creative_competitions(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_future_radar_signals (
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
);
CREATE INDEX IF NOT EXISTS idx_omega_radar_ch ON omega_future_radar_signals(channel_id, age_adjusted_velocity_ratio DESC);

CREATE TABLE IF NOT EXISTS omega_business_proposals (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,             -- new_channel | original_franchise | customer_segment | media_service | licensing_opportunity | production_cost_reduction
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
);
CREATE INDEX IF NOT EXISTS idx_omega_biz_cat ON omega_business_proposals(category, status);
