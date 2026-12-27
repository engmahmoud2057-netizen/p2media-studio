/**
 * P2Media Clean Architecture — SYNAPSE Experience Transfer Pure Policies (Domain)
 * ================================================================================
 */

import { CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";
import { containsCredentialPattern } from "../security/credential-policy.js";
import { detectPromptInjection } from "../knowledge/collective-brain-policies.js";
import { IMMUTABLE_GOVERNANCE_MODULES } from "./bounded-recursive-policies.js";

export const OMEGA_SYNAPSE_CONSTANTS = Object.freeze({
  VERSION: '10.0.0-synapse-shadow',
  MAX_PLAYBOOK_CHARS: 2200,
  MAX_PLAYBOOK_BULLETS: 14,
  SEMANTIC_DEDUPE_THRESHOLD: 0.78,
  NEGATIVE_TRANSFER_MARGIN: 0.0,
  REUSE_EXISTING_BUDGETS_ONLY: true,
  ADDITIONAL_SPEND_USD: 0,
  ADDITIONAL_PERMANENT_EMPLOYEES: 0,
  ADDITIONAL_CRON_TRIGGERS: 0,
  SHADOW_MODE_ONLY: true,
});

export const SYNAPSE_RESEARCH_EVALUATION = Object.freeze([
  Object.freeze({
    paper: 'Agentic Context Engineering (ACE)',
    url: 'https://arxiv.org/abs/2510.04618',
    adopted_principles: [
      'Structured compact delta-bullet playbooks instead of monolithic rewrites',
      'Incremental grow-and-refine deduplication preventing context collapse',
      'Dynamic targeted slice retrieval instead of dumping full history into prompts',
    ],
    rejected_for_prod: 'Unbounded LLM curator/reflector loops per turn (violates 5 calls/channel/day ceiling)',
  }),
  Object.freeze({
    paper: 'GEPA: Reflective Prompt Evolution',
    url: 'https://arxiv.org/abs/2507.19457',
    adopted_principles: [
      'Structured failure-trace & counterexample extraction into experience units',
      'Pareto-aware retention of non-dominated strategies across quality vs resource efficiency',
    ],
    rejected_for_prod: 'Python package install & 20-100+ rollout optimization sweeps (CF Workers incompatible & exceeds quota)',
  }),
]);

export const ADAPTIVE_REASONING_METHODS = Object.freeze([
  'DIRECT_RETRIEVAL',
  'DETERMINISTIC_COMPUTATION',
  'COMPACT_REASONING',
  'BOUNDED_COLLABORATION',
  'INDEPENDENT_VERIFICATION',
]);

export const TRANSFER_SCOPES = Object.freeze([
  'CROSS_EMPLOYEE',
  'CROSS_FORMAT',
  'CROSS_CHANNEL_GENERAL_PRINCIPLE',
  'UNSEEN_BUSINESS',
  'UNSEEN_PRODUCTION_FAILURE',
]);
export const TRANSFER_SCOPE_SET = new Set(TRANSFER_SCOPES);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

// Per-scope async mutex to protect concurrent playbook/experience updates

export function nowIso() {
  // Signed evaluator timestamps are UTC. Never compare against naive Cairo wall time.
  return new Date().toISOString();
}

export function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

export function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function cosineVec(a = {}, b = {}) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of Object.entries(a)) {
    na += v * v;
    if (b[k]) dot += v * b[k];
  }
  for (const v of Object.values(b)) nb += v * v;
  if (na <= 0 || nb <= 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function stableHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `syn_${(h >>> 0).toString(16)}`;
}

export function sanitizeReply(text = '') {
  return String(text || '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 24000);
}


export function checkGovernanceAndPoisoning(payload) {
  const s = JSON.stringify(payload || {});
  if (containsCredentialPattern(s)) return { ok: false, code: 'CREDENTIALS_FORBIDDEN_IN_SYNAPSE' };
  if (detectPromptInjection(s).suspicious) return { ok: false, code: 'MEMORY_POISONING_DETECTED' };
  const lower = s.toLowerCase();
  for (const mod of IMMUTABLE_GOVERNANCE_MODULES) {
    if (lower.includes(`override_${mod}`) || lower.includes(`disable_${mod}`) || lower.includes(`bypass_${mod}`)) {
      return { ok: false, code: 'IMMUTABLE_GOVERNANCE_VIOLATION', module: mod };
    }
  }
  return { ok: true };
}

/**
 * 1. Experience Compiler: transforms VERIFIED operational events into 12-field reusable knowledge units.
 *    NEVER converts unverified AI-generated reflections into validated knowledge!
 */

export const SYNAPSE_V2_CONFIG = Object.freeze({
  version: 'SYNAPSE-v2-omega12',
  min_uncertainty_or_difficulty_gate: 0.45,
  strict_relevance_threshold: 0.35,
  max_advisory_lines: 3,
  max_advisory_chars: 260,
  negative_transfer_decay_factor: 0.5,
  negative_transfer_suppress_count: 2,
  negative_transfer_suppress_delta_pp: -10.0,
});

export function compressToAdvisoryMicroRule(text = '', maxChars = 84) {
  const clean = sanitizeReply(String(text || ''))
    .replace(/\s+/g, ' ')
    .replace(/^[-•*\s]+/, '')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  const cut = clean.lastIndexOf(' ', maxChars - 1);
  return `${clean.slice(0, cut > 30 ? cut : maxChars - 1).trim()}…`;
}

