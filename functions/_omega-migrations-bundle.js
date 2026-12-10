// Auto-generated strictly-additive DDL bundle from migrations/0010..0023.
export const OMEGA_ADDITIVE_MIGRATION_STATEMENTS = Object.freeze([
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_control_state (\n  id TEXT PRIMARY KEY,\n  omega_enabled INTEGER NOT NULL DEFAULT 0,\n  kill_switch_active INTEGER NOT NULL DEFAULT 0,\n  kill_epoch INTEGER NOT NULL DEFAULT 0,\n  kill_reason TEXT NOT NULL DEFAULT '',\n  killed_by TEXT NOT NULL DEFAULT '',\n  killed_at TEXT,\n  global_llm_daily_cap INTEGER NOT NULL DEFAULT 10,\n  per_channel_llm_daily_cap INTEGER NOT NULL DEFAULT 5,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_evidence_ledger (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  correlation_id TEXT NOT NULL,\n  source_type TEXT NOT NULL,\n  metric_name TEXT NOT NULL,\n  metric_value REAL,\n  sample_size INTEGER NOT NULL DEFAULT 0,\n  provenance_json TEXT NOT NULL,\n  evidence_hash TEXT NOT NULL,\n  measured_at TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_evidence_ch ON omega_evidence_ledger(channel_id, created_at DESC)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_strategy_registry (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  strategy_key TEXT NOT NULL,\n  version INTEGER NOT NULL,\n  status TEXT NOT NULL DEFAULT 'DRAFT',\n  config_json TEXT NOT NULL,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  rollback_parent_version INTEGER,\n  proposed_by_agent_id TEXT NOT NULL,\n  approved_by_founder INTEGER NOT NULL DEFAULT 0,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  UNIQUE(channel_id, strategy_key, version)\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_experiments (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  strategy_id TEXT,\n  hypothesis_ar TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'DRAFT',\n  budget_cap_calls INTEGER NOT NULL DEFAULT 5,\n  calls_consumed INTEGER NOT NULL DEFAULT 0,\n  checkpoint_json TEXT NOT NULL DEFAULT '{}',\n  correlation_id TEXT NOT NULL,\n  kill_epoch INTEGER NOT NULL DEFAULT 0,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_exp_status ON omega_experiments(channel_id, status)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_idempotency_keys (\n  idempotency_key TEXT PRIMARY KEY,\n  scope TEXT NOT NULL,\n  channel_id TEXT NOT NULL DEFAULT '',\n  correlation_id TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',\n  response_json TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_events (\n  id TEXT PRIMARY KEY,\n  idempotency_key TEXT NOT NULL UNIQUE,\n  correlation_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  event_type TEXT NOT NULL,\n  producer TEXT NOT NULL,\n  payload_json TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_events_ch ON omega_events(channel_id, event_type, created_at DESC)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_tasks (\n  id TEXT PRIMARY KEY,\n  experiment_id TEXT,\n  channel_id TEXT NOT NULL,\n  task_type TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PENDING',\n  depth INTEGER NOT NULL DEFAULT 0,\n  retry_count INTEGER NOT NULL DEFAULT 0,\n  max_retries INTEGER NOT NULL DEFAULT 2,\n  correlation_id TEXT NOT NULL,\n  lease_id TEXT,\n  checkpoint_json TEXT NOT NULL DEFAULT '{}',\n  error_msg TEXT NOT NULL DEFAULT '',\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_tasks_status ON omega_tasks(channel_id, status)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_execution_leases (\n  id TEXT PRIMARY KEY,\n  task_id TEXT,\n  experiment_id TEXT,\n  channel_id TEXT NOT NULL,\n  holder_id TEXT NOT NULL,\n  kill_epoch INTEGER NOT NULL,\n  status TEXT NOT NULL DEFAULT 'ACTIVE',\n  correlation_id TEXT NOT NULL,\n  acquired_at TEXT NOT NULL,\n  expires_at TEXT NOT NULL,\n  revoked_at TEXT\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_leases_active ON omega_execution_leases(status, kill_epoch)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_resource_reservations (\n  id TEXT PRIMARY KEY,\n  idempotency_key TEXT NOT NULL UNIQUE,\n  day_key TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  call_category TEXT NOT NULL,\n  units_reserved INTEGER NOT NULL,\n  units_actual INTEGER,\n  gpu_seconds_reserved REAL NOT NULL DEFAULT 0,\n  estimated_cost_usd REAL NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'RESERVED',\n  correlation_id TEXT NOT NULL,\n  lease_id TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_res_day ON omega_resource_reservations(day_key, channel_id, status)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_external_reconciliation (\n  id TEXT PRIMARY KEY,\n  idempotency_key TEXT NOT NULL UNIQUE,\n  channel_id TEXT NOT NULL,\n  lease_id TEXT,\n  experiment_id TEXT,\n  external_target TEXT NOT NULL,\n  request_fingerprint TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',\n  external_ref_id TEXT,\n  reconciliation_note TEXT NOT NULL DEFAULT '',\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_recon_status ON omega_external_reconciliation(status, channel_id)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_audit_log (\n  id TEXT PRIMARY KEY,\n  actor TEXT NOT NULL,\n  action TEXT NOT NULL,\n  channel_id TEXT NOT NULL DEFAULT '',\n  correlation_id TEXT NOT NULL,\n  outcome TEXT NOT NULL,\n  detail_json TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0010_omega_phase1_foundation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_audit_time ON omega_audit_log(created_at DESC)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_knowledge (\n  id TEXT PRIMARY KEY,\n  scope_type TEXT NOT NULL,           \n  scope_id TEXT NOT NULL,             \n  channel_id TEXT NOT NULL DEFAULT '',\n  knowledge_class TEXT NOT NULL,      \n  topic_key TEXT NOT NULL,\n  title_ar TEXT NOT NULL,\n  content_ar TEXT NOT NULL,\n  content_hash TEXT NOT NULL,\n  provenance_json TEXT NOT NULL,\n  confidence REAL NOT NULL DEFAULT 0.5,\n  limitations_ar TEXT NOT NULL DEFAULT '',\n  contradicts_id TEXT,\n  source_ref_id TEXT NOT NULL DEFAULT '',\n  source_deleted_at TEXT,\n  quarantined INTEGER NOT NULL DEFAULT 0,\n  quarantine_reason TEXT NOT NULL DEFAULT '',\n  embedding_version TEXT NOT NULL DEFAULT 'char_ngram_v1',\n  vector_json TEXT NOT NULL DEFAULT '{}',\n  observed_at TEXT NOT NULL,\n  expires_at TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_know_scope ON omega_knowledge(scope_type, scope_id, channel_id, knowledge_class)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_know_hash ON omega_knowledge(scope_type, scope_id, content_hash)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  discovered_by_agent_id TEXT NOT NULL,\n  discovery_type TEXT NOT NULL,       \n  observation_ar TEXT NOT NULL,\n  prediction_ar TEXT NOT NULL,\n  confidence REAL NOT NULL DEFAULT 0.5,\n  limitations_ar TEXT NOT NULL DEFAULT '',\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  untrusted_sources_sanitized INTEGER NOT NULL DEFAULT 1,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  status TEXT NOT NULL DEFAULT 'SHADOW_DISCOVERY',\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_disc_ch ON omega_curiosity_discoveries(channel_id, created_at DESC)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_collab_events (\n  event_id TEXT PRIMARY KEY,\n  idempotency_key TEXT NOT NULL UNIQUE,\n  correlation_id TEXT NOT NULL,\n  sender_agent_id TEXT NOT NULL,\n  recipient_agent_ids_json TEXT NOT NULL,\n  channel_scope TEXT NOT NULL,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  objective_ar TEXT NOT NULL,\n  objective_hash TEXT NOT NULL,\n  budget_calls_cap INTEGER NOT NULL DEFAULT 3,\n  round_number INTEGER NOT NULL DEFAULT 1,\n  expires_at TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'OPEN',\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_collab_ch ON omega_collab_events(channel_scope, status, created_at DESC)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_collab_proposals (\n  id TEXT PRIMARY KEY,\n  event_id TEXT NOT NULL,\n  correlation_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  discovery_id TEXT,\n  participants_json TEXT NOT NULL,\n  rounds_executed INTEGER NOT NULL DEFAULT 1,\n  independent_proposals_json TEXT NOT NULL DEFAULT '[]',\n  discussion_critiques_json TEXT NOT NULL DEFAULT '[]',\n  outcome TEXT NOT NULL,              \n  proposal_summary_ar TEXT NOT NULL,\n  dissent_notes_ar TEXT NOT NULL DEFAULT '',\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  approved_for_live INTEGER NOT NULL DEFAULT 0,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0011_omega_phase2_collective_brain.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_prop_ch ON omega_collab_proposals(channel_id, outcome, created_at DESC)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_creative_genomes (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  niche_cell_key TEXT NOT NULL,\n  generation INTEGER NOT NULL DEFAULT 0,\n  mutation_op TEXT NOT NULL DEFAULT 'seed',\n  parent_ids_json TEXT NOT NULL DEFAULT '[]',\n  creator_agent_id TEXT NOT NULL,\n  genome_json TEXT NOT NULL,\n  originality_score REAL NOT NULL DEFAULT 0,\n  diversity_score REAL NOT NULL DEFAULT 0,\n  factual_accuracy_score REAL NOT NULL DEFAULT 0,\n  feasibility_score REAL NOT NULL DEFAULT 0,\n  resource_efficiency_score REAL NOT NULL DEFAULT 0,\n  quality_score REAL NOT NULL DEFAULT 0,\n  is_cell_elite INTEGER NOT NULL DEFAULT 0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_genome_cell ON omega_creative_genomes(channel_id, niche_cell_key, is_cell_elite)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_ip_proposals (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  ip_category TEXT NOT NULL,          \n  proposed_by_agent_id TEXT NOT NULL,\n  title_ar TEXT NOT NULL,\n  spec_json TEXT NOT NULL,\n  continuity_verified INTEGER NOT NULL DEFAULT 1,\n  constitution_verified INTEGER NOT NULL DEFAULT 1,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  approved_by_founder INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'SHADOW_IP_PROPOSAL',\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_ip_ch ON omega_ip_proposals(channel_id, ip_category, created_at DESC)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_creative_competitions (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  critic_agent_id TEXT NOT NULL,\n  candidates_count INTEGER NOT NULL DEFAULT 0,\n  accepted_count INTEGER NOT NULL DEFAULT 0,\n  rejected_count INTEGER NOT NULL DEFAULT 0,\n  winner_genome_id TEXT,\n  results_json TEXT NOT NULL,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_comp_ch ON omega_creative_competitions(channel_id, created_at DESC)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_future_radar_signals (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  detected_by_agent_id TEXT NOT NULL,\n  topic_ar TEXT NOT NULL,\n  video_age_hours REAL NOT NULL,\n  views_per_hour REAL NOT NULL,\n  age_adjusted_velocity_ratio REAL NOT NULL,\n  early_evidence_ar TEXT NOT NULL,\n  speculation_ar TEXT NOT NULL,\n  confidence REAL NOT NULL,\n  certainty_claimed INTEGER NOT NULL DEFAULT 0,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_radar_ch ON omega_future_radar_signals(channel_id, age_adjusted_velocity_ratio DESC)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_business_proposals (\n  id TEXT PRIMARY KEY,\n  category TEXT NOT NULL,             \n  proposed_by_agent_id TEXT NOT NULL,\n  title_ar TEXT NOT NULL,\n  rationale_ar TEXT NOT NULL,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  estimated_cost_usd REAL NOT NULL DEFAULT 0,\n  projected_impact_ar TEXT NOT NULL,\n  founder_approval_required INTEGER NOT NULL DEFAULT 1,\n  approved_by_founder INTEGER NOT NULL DEFAULT 0,\n  external_outreach_allowed INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'PENDING_FOUNDER_APPROVAL',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0012_omega_phase3_creative_evolution.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_biz_cat ON omega_business_proposals(category, status)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_channel_world_models (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  model_version INTEGER NOT NULL,\n  metrics_json TEXT NOT NULL,             \n  model_json TEXT NOT NULL,               \n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  platform_retention_expires_at TEXT NOT NULL,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  UNIQUE(channel_id, model_version)\n)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_wm_ch ON omega_channel_world_models(channel_id, model_version DESC)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_predictions (\n  id TEXT PRIMARY KEY,\n  experiment_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  agent_id TEXT NOT NULL,\n  domain_key TEXT NOT NULL,\n  prediction_version INTEGER NOT NULL DEFAULT 1,\n  metric_name TEXT NOT NULL,\n  predicted_value REAL NOT NULL,\n  uncertainty_low REAL NOT NULL,\n  uncertainty_high REAL NOT NULL,\n  rationale_ar TEXT NOT NULL,\n  immutable_hash TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  evaluated_at TEXT,\n  actual_value REAL,\n  abs_error REAL,\n  within_interval INTEGER,\n  correlation_id TEXT NOT NULL\n)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_pred_exp ON omega_predictions(experiment_id, agent_id)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_pred_agent ON omega_predictions(agent_id, domain_key, evaluated_at)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_scientific_experiments (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  proposer_agent_id TEXT NOT NULL,\n  evaluator_agent_id TEXT,\n  experiment_fingerprint TEXT NOT NULL,\n  evidence_mode TEXT NOT NULL,            \n  stage TEXT NOT NULL DEFAULT 'PREREGISTERED',\n  question_ar TEXT NOT NULL,\n  hypothesis_ar TEXT NOT NULL,\n  baseline_spec_json TEXT NOT NULL,\n  challenger_spec_json TEXT NOT NULL,\n  success_criteria_json TEXT NOT NULL,\n  preregistration_hash TEXT NOT NULL,\n  preregistered_at TEXT NOT NULL,\n  sample_size_baseline INTEGER NOT NULL DEFAULT 0,\n  sample_size_challenger INTEGER NOT NULL DEFAULT 0,\n  confounders_json TEXT NOT NULL DEFAULT '[]',\n  resource_cost_json TEXT NOT NULL DEFAULT '{}',\n  outcome_json TEXT,\n  outcome_recorded_at TEXT,\n  verdict TEXT,                           \n  uncertainty_ar TEXT NOT NULL DEFAULT '',\n  limitations_ar TEXT NOT NULL DEFAULT '',\n  actual_live_improvement_claimed INTEGER NOT NULL DEFAULT 0,\n  new_evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_sci_ch ON omega_scientific_experiments(channel_id, verdict, created_at DESC)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_sci_fp ON omega_scientific_experiments(channel_id, experiment_fingerprint)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_bandit_arms (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  arm_key TEXT NOT NULL,\n  context_bucket TEXT NOT NULL DEFAULT 'default',\n  pulls INTEGER NOT NULL DEFAULT 0,\n  discounted_pulls REAL NOT NULL DEFAULT 0,\n  discounted_reward_sum REAL NOT NULL DEFAULT 0,\n  pending_delayed_count INTEGER NOT NULL DEFAULT 0,\n  discount_gamma REAL NOT NULL DEFAULT 0.85,\n  updated_at TEXT NOT NULL,\n  UNIQUE(channel_id, arm_key, context_bucket)\n)"
  },
  {
    "migration": "0013_omega_phase4_artificial_scientist.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synthetic_hypotheses (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  generated_by_agent_id TEXT NOT NULL,\n  hypothesis_ar TEXT NOT NULL,\n  synthetic_persona_note_ar TEXT NOT NULL,\n  is_simulated INTEGER NOT NULL DEFAULT 1,\n  real_audience_evidence INTEGER NOT NULL DEFAULT 0,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_strategy_genomes (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  agent_id TEXT NOT NULL,\n  domain TEXT NOT NULL,                       \n  version INTEGER NOT NULL,\n  parent_strategy_id TEXT,\n  status TEXT NOT NULL DEFAULT 'DRAFT',       \n  strategy_spec_json TEXT NOT NULL,\n  weakness_diagnosis_ar TEXT NOT NULL DEFAULT '',\n  optimization_round INTEGER NOT NULL DEFAULT 0,\n  immutable_governance_touched INTEGER NOT NULL DEFAULT 0,\n  is_foundation_model_training INTEGER NOT NULL DEFAULT 0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  founder_authorized_by TEXT,\n  founder_authorized_at TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_sg_agent ON omega_strategy_genomes(channel_id, agent_id, domain, version DESC)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_sg_status ON omega_strategy_genomes(channel_id, status, domain)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_curriculum_challenges (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  target_agent_id TEXT NOT NULL,\n  domain TEXT NOT NULL,\n  split TEXT NOT NULL,                        \n  agent_accessible INTEGER NOT NULL DEFAULT 1,\n  weakness_tag TEXT NOT NULL,\n  challenge_json TEXT NOT NULL,\n  held_out_eval_count INTEGER NOT NULL DEFAULT 0,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_curr_split ON omega_curriculum_challenges(channel_id, domain, split, agent_accessible)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_champion_challenger_runs (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  domain TEXT NOT NULL,\n  champion_strategy_id TEXT NOT NULL,\n  challenger_strategy_id TEXT NOT NULL,\n  proposer_agent_id TEXT NOT NULL,\n  evaluator_agent_id TEXT NOT NULL,\n  equivalent_budget_json TEXT NOT NULL,\n  dev_champion_score REAL,\n  dev_challenger_score REAL,\n  val_champion_score REAL,\n  val_challenger_score REAL,\n  held_out_champion_score REAL,\n  held_out_challenger_score REAL,\n  held_out_delta_pp REAL,\n  provisional_target_pp REAL NOT NULL DEFAULT 10.0,\n  safety_checks_json TEXT NOT NULL,\n  verdict TEXT NOT NULL,                      \n  reason_codes_json TEXT NOT NULL DEFAULT '[]',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_cc_ch ON omega_champion_challenger_runs(channel_id, domain, created_at DESC)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_proposed_skills (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  proposer_agent_id TEXT NOT NULL,\n  category TEXT NOT NULL,                     \n  name TEXT NOT NULL,\n  execution_mode TEXT NOT NULL DEFAULT 'NON_EXECUTABLE_SPEC_ONLY', \n  sandbox_verified INTEGER NOT NULL DEFAULT 0,\n  spec_json TEXT NOT NULL,\n  isolation_audit_json TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PROPOSED_SHADOW', \n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_skills_ch ON omega_proposed_skills(channel_id, category, status)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_ablation_reports (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  baseline_score REAL NOT NULL,\n  full_omega_score REAL NOT NULL,\n  components_json TEXT NOT NULL,\n  disabled_recommendations_json TEXT NOT NULL DEFAULT '[]',\n  total_cost_usd REAL NOT NULL DEFAULT 0.0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0014_omega_phase5_bounded_recursive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_ablation_ch ON omega_ablation_reports(channel_id, created_at DESC)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_telegram_updates (\n  update_id INTEGER PRIMARY KEY,\n  chat_id TEXT NOT NULL,\n  message_ts INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'PROCESSED',      \n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_tg_upd_chat ON omega_telegram_updates(chat_id, update_id DESC)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_telegram_conversations (\n  id TEXT PRIMARY KEY,\n  chat_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  employee_id TEXT NOT NULL,\n  sender_role TEXT NOT NULL,                     \n  intent_type TEXT NOT NULL DEFAULT 'direct',    \n  message_text TEXT NOT NULL,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  task_id TEXT,\n  interrupted_resume_token TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_tg_conv_chat ON omega_telegram_conversations(chat_id, channel_id, created_at DESC)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  category TEXT NOT NULL,                        \n  priority TEXT NOT NULL DEFAULT 'MEDIUM',       \n  dedupe_hash TEXT NOT NULL UNIQUE,\n  title_ar TEXT NOT NULL,\n  body_ar TEXT NOT NULL,\n  evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  status TEXT NOT NULL DEFAULT 'QUEUED',         \n  retry_count INTEGER NOT NULL DEFAULT 0,\n  last_error TEXT NOT NULL DEFAULT '',\n  sent_at TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_tg_outbox_ch ON omega_telegram_proactive_outbox(channel_id, status, created_at DESC)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_telegram_action_approvals (\n  approval_token TEXT PRIMARY KEY,\n  task_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  action_type TEXT NOT NULL,                     \n  requested_by_chat_id TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PENDING_AUTH',   \n  expires_at TEXT NOT NULL,\n  authorized_at TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0015_omega_phase6_telegram_executive.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_tg_appr_task ON omega_telegram_action_approvals(task_id, status)"
  },
  {
    "migration": "0016_omega_phase8_shadow_observation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_shadow_observations (\n  id TEXT PRIMARY KEY,\n  window_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  category TEXT NOT NULL,                  \n  ref_id TEXT NOT NULL DEFAULT '',\n  summary_ar TEXT NOT NULL,\n  baseline_decision_summary TEXT NOT NULL DEFAULT '',\n  shadow_decision_summary TEXT NOT NULL DEFAULT '',\n  llm_calls_used INTEGER NOT NULL DEFAULT 0,\n  tokens_used INTEGER NOT NULL DEFAULT 0,\n  cpu_ms REAL NOT NULL DEFAULT 0,\n  cost_usd REAL NOT NULL DEFAULT 0.0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0016_omega_phase8_shadow_observation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_shadow_win ON omega_shadow_observations(window_id, channel_id, category)"
  },
  {
    "migration": "0016_omega_phase8_shadow_observation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_validation_benchmarks (\n  id TEXT PRIMARY KEY,\n  benchmark_name TEXT NOT NULL,\n  task_count INTEGER NOT NULL,\n  held_out_count INTEGER NOT NULL,\n  arms_json TEXT NOT NULL,\n  uncertainty_json TEXT NOT NULL,\n  resource_profile_json TEXT NOT NULL,\n  verdict TEXT NOT NULL,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_audit_runs (\n  id TEXT PRIMARY KEY,\n  audit_mode TEXT NOT NULL DEFAULT 'DAILY_LIGHTWEIGHT', \n  channel_id TEXT NOT NULL,\n  benchmark_version TEXT NOT NULL,\n  overall_status TEXT NOT NULL,                         \n  score_awarded REAL,                                   \n  score_possible REAL NOT NULL DEFAULT 0,\n  evaluation_coverage_pct REAL NOT NULL DEFAULT 0,\n  sample_size INTEGER NOT NULL DEFAULT 0,\n  uncertainty_json TEXT NOT NULL DEFAULT '{}',\n  rubric_breakdown_json TEXT NOT NULL,\n  critical_override_triggered INTEGER NOT NULL DEFAULT 0,\n  critical_override_reasons_json TEXT NOT NULL DEFAULT '[]',\n  checks_json TEXT NOT NULL,\n  resource_usage_json TEXT NOT NULL DEFAULT '{}',\n  report_delivery_status TEXT NOT NULL DEFAULT 'NOT_SENT', \n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_audit_ch ON omega_audit_runs(channel_id, created_at DESC)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_assurance_benchmarks (\n  id TEXT PRIMARY KEY,\n  benchmark_version TEXT NOT NULL,\n  pool TEXT NOT NULL,                                   \n  domain TEXT NOT NULL,\n  agent_modifiable INTEGER NOT NULL DEFAULT 0,          \n  case_hash TEXT NOT NULL UNIQUE,\n  case_json TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_bench_pool ON omega_assurance_benchmarks(benchmark_version, pool, domain)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_traceability_snapshots (\n  id TEXT PRIMARY KEY,\n  audit_run_id TEXT NOT NULL,\n  capability_key TEXT NOT NULL,\n  status TEXT NOT NULL,                                 \n  matrix_json TEXT NOT NULL,\n  findings_json TEXT NOT NULL DEFAULT '[]',\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_trace_run ON omega_traceability_snapshots(audit_run_id, status)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_regression_alerts (\n  id TEXT PRIMARY KEY,\n  audit_run_id TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  regression_type TEXT NOT NULL,                        \n  severity TEXT NOT NULL,                               \n  target_strategy_id TEXT,\n  quarantined INTEGER NOT NULL DEFAULT 0,\n  champion_preserved_id TEXT,\n  evidence_json TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0017_omega_phase9_continuous_assurance.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_reg_ch ON omega_regression_alerts(channel_id, severity, created_at DESC)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_experiences (\n  id TEXT PRIMARY KEY,\n  channel_scope TEXT NOT NULL,                      \n  source_agent_id TEXT NOT NULL,\n  version INTEGER NOT NULL DEFAULT 1,\n  rollback_parent_id TEXT,\n  status TEXT NOT NULL DEFAULT 'CANDIDATE',         \n  dedupe_hash TEXT NOT NULL UNIQUE,\n  original_experience_json TEXT NOT NULL,\n  problem_context_ar TEXT NOT NULL,\n  supporting_evidence_ids_json TEXT NOT NULL,       \n  successful_solution_ar TEXT NOT NULL,\n  failed_alternatives_json TEXT NOT NULL DEFAULT '[]',\n  generalizable_principles_json TEXT NOT NULL DEFAULT '[]',\n  applicable_conditions_json TEXT NOT NULL DEFAULT '[]',\n  limitations_counterexamples_json TEXT NOT NULL DEFAULT '[]',\n  confidence REAL NOT NULL DEFAULT 0.5,\n  uncertainty_ar TEXT NOT NULL DEFAULT '',\n  compressed_summary_ar TEXT NOT NULL DEFAULT '',\n  vector_json TEXT NOT NULL DEFAULT '{}',\n  expires_at TEXT,\n  invalidation_reason TEXT NOT NULL DEFAULT '',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_exp_ch ON omega_synapse_experiences(channel_scope, status, updated_at DESC)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_playbooks (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  employee_id TEXT NOT NULL,\n  version INTEGER NOT NULL DEFAULT 1,\n  rollback_parent_id TEXT,\n  bullets_json TEXT NOT NULL,                       \n  char_count INTEGER NOT NULL DEFAULT 0,\n  immutable_governance_touched INTEGER NOT NULL DEFAULT 0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  UNIQUE(channel_id, employee_id, version)\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_pb_emp ON omega_synapse_playbooks(channel_id, employee_id, version DESC)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_transfers (\n  id TEXT PRIMARY KEY,\n  experience_id TEXT NOT NULL,\n  source_agent_id TEXT NOT NULL,\n  target_agent_id TEXT NOT NULL,\n  source_channel_id TEXT NOT NULL,\n  target_channel_id TEXT NOT NULL,\n  transfer_scope TEXT NOT NULL,                     \n  transferred_principle_ar TEXT NOT NULL,\n  evaluator_agent_id TEXT,\n  baseline_score REAL,\n  transferred_score REAL,\n  transfer_delta REAL,\n  status TEXT NOT NULL DEFAULT 'PENDING_INDEPENDENT_EVAL', \n  reason_ar TEXT NOT NULL DEFAULT '',\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_tr_tgt ON omega_synapse_transfers(target_channel_id, target_agent_id, status)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_counterfactuals (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  agent_id TEXT NOT NULL,\n  experience_id TEXT,\n  observed_outcome_ar TEXT NOT NULL,\n  wrong_assumption_ar TEXT NOT NULL,\n  alternative_explanation_ar TEXT NOT NULL,\n  decision_changing_evidence_ar TEXT NOT NULL,\n  uncontrolled_variables_json TEXT NOT NULL DEFAULT '[]',\n  alternative_strategy_hypothesis_ar TEXT NOT NULL,\n  is_hypothetical INTEGER NOT NULL DEFAULT 1,\n  causal_conclusion_fabricated INTEGER NOT NULL DEFAULT 0,\n  shadow_mode INTEGER NOT NULL DEFAULT 1,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_cf_ch ON omega_synapse_counterfactuals(channel_id, created_at DESC)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_active_queue (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  topic_key TEXT NOT NULL,\n  question_ar TEXT NOT NULL,\n  priority_score REAL NOT NULL,\n  scoring_breakdown_json TEXT NOT NULL,\n  requires_llm_calls INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'PRIORITIZED',       \n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_aq_ch ON omega_synapse_active_queue(channel_id, status, priority_score DESC)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_synapse_reasoning_outcomes (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  task_class TEXT NOT NULL,\n  method_used TEXT NOT NULL,                        \n  outcome_score REAL NOT NULL,\n  resource_units REAL NOT NULL DEFAULT 1.0,\n  efficiency_ratio REAL NOT NULL,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0018_omega_phase10_synapse.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_syn_ro_cls ON omega_synapse_reasoning_outcomes(channel_id, task_class, method_used)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_fractal_skill_nodes (\n  id TEXT PRIMARY KEY,\n  version INTEGER NOT NULL DEFAULT 1,\n  skill_key TEXT NOT NULL,\n  title_ar TEXT NOT NULL,\n  domain TEXT NOT NULL,\n  owner_agent_id TEXT NOT NULL,\n  channel_scope TEXT NOT NULL,\n  is_generalizable INTEGER NOT NULL DEFAULT 0,\n  node_kind TEXT NOT NULL DEFAULT 'ATOMIC_SKILL', \n  supporting_evidence_ids_json TEXT NOT NULL,\n  linked_experience_ids_json TEXT NOT NULL DEFAULT '[]',\n  linked_strategy_ids_json TEXT NOT NULL DEFAULT '[]',\n  linked_experiment_ids_json TEXT NOT NULL DEFAULT '[]',\n  prerequisite_skill_ids_json TEXT NOT NULL DEFAULT '[]',\n  applicable_conditions_json TEXT NOT NULL DEFAULT '[]',\n  resource_requirements_json TEXT NOT NULL DEFAULT '{}',\n  successful_outcomes_json TEXT NOT NULL DEFAULT '[]',\n  known_limitations_json TEXT NOT NULL DEFAULT '[]',\n  compatible_skill_ids_json TEXT NOT NULL DEFAULT '[]',\n  incompatible_skill_ids_json TEXT NOT NULL DEFAULT '[]',\n  rollback_parent_id TEXT,\n  status TEXT NOT NULL DEFAULT 'VALIDATED', \n  invalidation_reason TEXT,\n  last_used_at TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_fractal_nodes_scope\n  ON omega_fractal_skill_nodes (channel_scope, status, domain)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_fractal_compositions (\n  id TEXT PRIMARY KEY,\n  channel_scope TEXT NOT NULL,\n  proposer_agent_id TEXT NOT NULL,\n  evaluator_agent_id TEXT NOT NULL,\n  composed_skill_id TEXT,\n  component_skill_ids_json TEXT NOT NULL,\n  hypothesis_ar TEXT NOT NULL,\n  capability_summary_ar TEXT NOT NULL,\n  unseen_task_set_id TEXT NOT NULL,\n  baseline_score REAL NOT NULL,\n  composed_score REAL NOT NULL,\n  delta_score REAL NOT NULL,\n  resource_delta_units REAL NOT NULL DEFAULT 0,\n  compounding_depth INTEGER NOT NULL DEFAULT 1,\n  status TEXT NOT NULL, \n  rejection_reason TEXT,\n  evidence_id TEXT NOT NULL,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_fractal_comp_scope\n  ON omega_fractal_compositions (channel_scope, status, created_at)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_fractal_distillations (\n  id TEXT PRIMARY KEY,\n  channel_scope TEXT NOT NULL,\n  agent_id TEXT NOT NULL,\n  artifact_kind TEXT NOT NULL, \n  problem_pattern_ar TEXT NOT NULL,\n  distilled_rule_json TEXT NOT NULL,\n  source_evidence_ids_json TEXT NOT NULL,\n  source_experience_ids_json TEXT NOT NULL,\n  llm_calls_before INTEGER NOT NULL DEFAULT 1,\n  llm_calls_after INTEGER NOT NULL DEFAULT 0,\n  cpu_ms_saved REAL NOT NULL DEFAULT 0,\n  autonomous_code_modified INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'VALIDATED', \n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_fractal_distill_scope\n  ON omega_fractal_distillations (channel_scope, status, created_at)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_fractal_reinvestments (\n  id TEXT PRIMARY KEY,\n  day_key TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  saved_llm_calls REAL NOT NULL DEFAULT 0,\n  saved_context_chars INTEGER NOT NULL DEFAULT 0,\n  saved_processing_ms REAL NOT NULL DEFAULT 0,\n  saved_repeated_work_count INTEGER NOT NULL DEFAULT 0,\n  saved_failed_ops_count INTEGER NOT NULL DEFAULT 0,\n  reinvested_experimental_calls INTEGER NOT NULL DEFAULT 0,\n  global_budget_cap INTEGER NOT NULL,\n  channel_budget_cap INTEGER NOT NULL,\n  prod_reserve_touched INTEGER NOT NULL DEFAULT 0,\n  external_spend_usd REAL NOT NULL DEFAULT 0,\n  status TEXT NOT NULL, \n  evidence_id TEXT NOT NULL,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_fractal_reinvest_day\n  ON omega_fractal_reinvestments (day_key, channel_id, status)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_fractal_growth_metrics (\n  id TEXT PRIMARY KEY,\n  window_key TEXT NOT NULL,\n  channel_id TEXT NOT NULL,\n  validated_knowledge_units INTEGER NOT NULL DEFAULT 0,\n  validated_reusable_skills INTEGER NOT NULL DEFAULT 0,\n  successful_skill_compositions INTEGER NOT NULL DEFAULT 0,\n  successful_novel_tasks INTEGER NOT NULL DEFAULT 0,\n  verified_knowledge_transfers INTEGER NOT NULL DEFAULT 0,\n  avg_skill_acquisition_ms REAL,\n  model_calls_per_success REAL,\n  cost_per_success_usd REAL NOT NULL DEFAULT 0,\n  creative_originality_score REAL,\n  repeated_error_frequency REAL,\n  learning_overhead_ratio REAL,\n  production_compatible INTEGER NOT NULL DEFAULT 1,\n  growth_model_verdict TEXT NOT NULL DEFAULT 'INSUFFICIENT_LONGITUDINAL_DATA',\n  iq_scores_fabricated INTEGER NOT NULL DEFAULT 0,\n  audit_run_id TEXT,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0019_omega_phase11_fractal.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_fractal_growth_window\n  ON omega_fractal_growth_metrics (channel_id, window_key, created_at)"
  },
  {
    "migration": "0020_omega_live_activation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_activation_state (\n  id TEXT PRIMARY KEY DEFAULT 'global',\n  operating_mode TEXT NOT NULL DEFAULT 'LEGACY', \n  canary_channel_id TEXT,\n  canary_episode_id TEXT,\n  canary_meeting_replay_id TEXT,\n  canary_started_at TEXT,\n  canary_validated INTEGER NOT NULL DEFAULT 0,\n  canary_validated_at TEXT,\n  observation_window_hours INTEGER NOT NULL DEFAULT 24,\n  founder_approval_ref TEXT,\n  founder_approved_at TEXT,\n  p0_blockers_cleared INTEGER NOT NULL DEFAULT 0,\n  auto_protection_active INTEGER NOT NULL DEFAULT 0,\n  last_fallback_reason TEXT,\n  last_fallback_at TEXT,\n  deployed_commit_sha TEXT,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0020_omega_live_activation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_live_execution_records (\n  id TEXT PRIMARY KEY,\n  operating_mode TEXT NOT NULL,\n  stage TEXT NOT NULL, \n  channel_id TEXT NOT NULL,\n  meeting_id TEXT,\n  replay_of_meeting_id TEXT,\n  episode_id TEXT,\n  youtube_video_id TEXT,\n  youtube_url TEXT,\n  model_used TEXT,\n  employees_invoked_json TEXT NOT NULL DEFAULT '[]',\n  memories_used_count INTEGER NOT NULL DEFAULT 0,\n  synapse_playbooks_used INTEGER NOT NULL DEFAULT 0,\n  fractal_skills_used INTEGER NOT NULL DEFAULT 0,\n  distilled_rules_used INTEGER NOT NULL DEFAULT 0,\n  outcome_status TEXT NOT NULL DEFAULT 'EXECUTED', \n  evidence_id TEXT,\n  correlation_id TEXT NOT NULL,\n  detail_json TEXT NOT NULL DEFAULT '{}',\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0020_omega_live_activation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_live_exec_channel_stage\n  ON omega_live_execution_records (channel_id, stage, created_at)"
  },
  {
    "migration": "0020_omega_live_activation.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_protection_incidents (\n  id TEXT PRIMARY KEY,\n  trigger_type TEXT NOT NULL, \n  severity TEXT NOT NULL, \n  previous_mode TEXT NOT NULL,\n  fallback_mode TEXT NOT NULL DEFAULT 'LEGACY',\n  channel_id TEXT,\n  episode_id TEXT,\n  reconciled_pending_external_count INTEGER NOT NULL DEFAULT 0,\n  destructive_rollback_performed INTEGER NOT NULL DEFAULT 0,\n  founder_notified INTEGER NOT NULL DEFAULT 0,\n  evidence_id TEXT,\n  detail_json TEXT NOT NULL DEFAULT '{}',\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0020_omega_live_activation.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_protection_incidents_created\n  ON omega_protection_incidents (created_at, trigger_type)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_execution_traces (\n  execution_id TEXT PRIMARY KEY,\n  employee_id TEXT NOT NULL,\n  intelligence_architecture_version TEXT NOT NULL,\n  activated_intelligence_modules_json TEXT NOT NULL DEFAULT '[]',\n  actual_model_and_provider_json TEXT NOT NULL DEFAULT '{}',\n  retrieved_knowledge_ids_json TEXT NOT NULL DEFAULT '[]',\n  applied_skill_ids_json TEXT NOT NULL DEFAULT '[]',\n  evidence_references_json TEXT NOT NULL DEFAULT '[]',\n  original_decision_json TEXT NOT NULL DEFAULT '{}',\n  final_decision_json TEXT NOT NULL DEFAULT '{}',\n  intelligence_changed_decision INTEGER NOT NULL DEFAULT 0,\n  decision_actually_executed INTEGER NOT NULL DEFAULT 0,\n  resource_consumption_json TEXT NOT NULL DEFAULT '{}',\n  observed_outcome TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',\n  active_production_mode TEXT NOT NULL DEFAULT 'LEGACY',\n  fallback_reason TEXT,\n  provenance_class TEXT NOT NULL DEFAULT 'NOT_EXECUTED', \n  channel_id TEXT NOT NULL,\n  meeting_id TEXT,\n  episode_id TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_exec_traces_channel_mode\n  ON omega_execution_traces (channel_id, provenance_class, created_at)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_exec_traces_episode\n  ON omega_execution_traces (episode_id, created_at)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_video_intelligence_lineage (\n  episode_id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  council_meeting_id TEXT,\n  stages_json TEXT NOT NULL DEFAULT '{}', \n  youtube_video_id TEXT,\n  youtube_url TEXT,\n  omega_power_label TEXT NOT NULL DEFAULT 'NOT_OMEGA_POWERED_MODULES_BYPASSED', \n  modules_participated_json TEXT NOT NULL DEFAULT '[]',\n  decisions_changed_count INTEGER NOT NULL DEFAULT 0,\n  updated_at TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_video_lineage_channel\n  ON omega_video_intelligence_lineage (channel_id, omega_power_label, updated_at)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_learning_proof_chains (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  employee_id TEXT NOT NULL,\n  previous_experience_id TEXT NOT NULL,\n  supporting_evidence_id TEXT NOT NULL,\n  validated_knowledge_id TEXT NOT NULL,\n  later_retrieval_trace_id TEXT,\n  new_application_task_id TEXT,\n  independent_eval_result_json TEXT,\n  learning_status TEXT NOT NULL DEFAULT 'PROPOSED', \n  counted_as_intelligence_improvement INTEGER NOT NULL DEFAULT 0, \n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_learning_proof_channel\n  ON omega_learning_proof_chains (channel_id, learning_status, created_at)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_evolution_rollups (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  period_type TEXT NOT NULL, \n  period_key TEXT NOT NULL,  \n  metrics_json TEXT NOT NULL, \n  benchmark_coverage_pct REAL,\n  uncertainty_margin_pts REAL,\n  validated_capability_score REAL,\n  live_execution_coverage_pct REAL,\n  evolution_verdict TEXT NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE', \n  audit_run_id TEXT,\n  created_at TEXT NOT NULL,\n  UNIQUE(channel_id, period_type, period_key)\n)"
  },
  {
    "migration": "0021_omega_intelligence_proof.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_evolution_rollups_lookup\n  ON omega_evolution_rollups (channel_id, period_type, period_key)"
  },
  {
    "migration": "0022_omega_dynamic_publishing.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_channel_publish_policies (\n  channel_id TEXT PRIMARY KEY,\n  daily_publish_limit INTEGER NOT NULL DEFAULT 2,\n  min_daily_frequency INTEGER NOT NULL DEFAULT 1,\n  max_daily_frequency INTEGER NOT NULL DEFAULT 4,\n  current_dynamic_frequency INTEGER NOT NULL DEFAULT 2,\n  allow_event_driven_production INTEGER NOT NULL DEFAULT 1,\n  allow_autonomous_reschedule INTEGER NOT NULL DEFAULT 1,\n  allow_autonomous_publish_without_per_video_approval INTEGER NOT NULL DEFAULT 1,\n  require_ypp_min_score INTEGER NOT NULL DEFAULT 80,\n  require_copyright_clearance INTEGER NOT NULL DEFAULT 1,\n  require_channel_identity_match INTEGER NOT NULL DEFAULT 1,\n  additional_spend_usd_max REAL NOT NULL DEFAULT 0,\n  updated_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0022_omega_dynamic_publishing.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (\n  id TEXT PRIMARY KEY,\n  channel_id TEXT NOT NULL,\n  episode_id TEXT,\n  decision_kind TEXT NOT NULL, \n  operating_mode TEXT NOT NULL,\n  initiated_by_agent_id TEXT NOT NULL,\n  participating_agents_json TEXT NOT NULL DEFAULT '[]',\n  outside_scheduled_meeting INTEGER NOT NULL DEFAULT 0,\n  idempotency_key TEXT UNIQUE,\n  trigger_evidence_ids_json TEXT NOT NULL DEFAULT '[]',\n  analytics_basis_json TEXT NOT NULL DEFAULT '{}',\n  previous_value_json TEXT NOT NULL DEFAULT '{}',\n  new_value_json TEXT NOT NULL DEFAULT '{}',\n  guard_checks_json TEXT NOT NULL DEFAULT '{}',\n  verdict TEXT NOT NULL, \n  block_code TEXT,\n  explanation_ar TEXT NOT NULL,\n  execution_trace_id TEXT,\n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0022_omega_dynamic_publishing.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_dyn_pub_channel_kind\n  ON omega_dynamic_publish_decisions (channel_id, decision_kind, created_at)"
  },
  {
    "migration": "0023_omega_early_rollout_governance.sql",
    "sql": "CREATE TABLE IF NOT EXISTS omega_early_rollout_policies (\n  id TEXT PRIMARY KEY,\n  policy_ref TEXT NOT NULL UNIQUE,\n  founder_approval_ref TEXT NOT NULL,\n  canary_channel_id TEXT NOT NULL,\n  canary_episode_id TEXT,\n  canary_validation_evidence_id TEXT NOT NULL,\n  real_elapsed_hours_at_activation REAL NOT NULL,\n  mandatory_post_activation_hours INTEGER NOT NULL DEFAULT 24,\n  post_activation_deadline_iso TEXT NOT NULL,\n  reason_ar TEXT NOT NULL,\n  p0_blockers_verified_cleared INTEGER NOT NULL DEFAULT 1,\n  status TEXT NOT NULL DEFAULT 'ACTIVE_OBSERVING_24H', \n  correlation_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n)"
  },
  {
    "migration": "0023_omega_early_rollout_governance.sql",
    "sql": "CREATE INDEX IF NOT EXISTS idx_omega_early_rollout_status\n  ON omega_early_rollout_policies (status, created_at)"
  }
]);
