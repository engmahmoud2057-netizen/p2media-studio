/**
 * P2Media Clean Architecture — FRACTAL Skill Graph Pure Policies & Cycle Detection (Domain)
 * ==========================================================================================
 */

import { cairoNow, CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";
import { containsCredentialPattern } from "../security/credential-policy.js";
import { detectPromptInjection } from "../knowledge/collective-brain-policies.js";
import { IMMUTABLE_GOVERNANCE_MODULES } from "./bounded-recursive-policies.js";

export const OMEGA_FRACTAL_CONSTANTS = Object.freeze({
  VERSION: '11.0.0-fractal-shadow',
  MAX_COMPOUNDING_DEPTH: 2,
  MAX_REINVESTMENT_RATIO: 0.4,
  MIN_COMPOSITION_DELTA: 0.03,
  MIN_DISTILLATION_EVIDENCE_COUNT: 2,
  MIN_LONGITUDINAL_WINDOWS: 7,
  STALE_SKILL_MAX_DAYS: 45,
  ADDITIONAL_SPEND_USD: 0,
  ADDITIONAL_PERMANENT_EMPLOYEES: 0,
  ADDITIONAL_CRON_TRIGGERS: 0,
  AUTONOMOUS_CODE_MODIFICATION_ALLOWED: false,
  FOUNDATION_MODEL_TRAINING_ALLOWED: false,
  AUTONOMOUS_DEPLOYMENT_ALLOWED: false,
  FICTIONAL_IQ_SCORES_ALLOWED: false,
  SHADOW_MODE_ONLY: true,
  STOP_ARCHITECTURAL_EXPANSION_AFTER_PHASE_11: true,
});

export const FRACTAL_CURRICULUM_DOMAINS = Object.freeze([
  'reasoning',
  'creative_originality',
  'audience_understanding',
  'business_intelligence',
  'production_optimization',
  'critical_thinking',
  'memory_usage',
  'knowledge_transfer',
  'collaboration',
]);
export const CURRICULUM_DOMAIN_SET = new Set(FRACTAL_CURRICULUM_DOMAINS);

export const DISTILLATION_ARTIFACT_KINDS = Object.freeze([
  'COMPACT_DECISION_RULE',
  'REUSABLE_PLAYBOOK',
  'DECLARATIVE_WORKFLOW',
  'DETERMINISTIC_OPERATION',
  'STRUCTURED_KNOWLEDGE',
]);
export const DISTILLATION_KIND_SET = new Set(DISTILLATION_ARTIFACT_KINDS);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));
export const AGENT_BY_ID = new Map(CREATOR_AGENTS_10.map((a) => [a.id, a]));
export const IMMUTABLE_GOVERNANCE_SET = new Set(IMMUTABLE_GOVERNANCE_MODULES || []);

// Per-scope async mutex to serialize concurrent FRACTAL graph/learning updates cleanly

export function nowIso() {
  // Signed evaluator timestamps are UTC. Never compare against naive Cairo wall time.
  return new Date().toISOString();
}

export function todayKey() {
  const c = cairoNow();
  return (c && typeof c === 'object' && c.date) ? c.date : nowIso().slice(0, 10);
}

export function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

export function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function cosineVec(a = {}, b = {}) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  return (na > 0 && nb > 0) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export function sanitizeSafeReplyText(text) {
  let out = String(text || '');
  out = out.replace(/<thought>[\s\S]*?<\/thought>/gi, '');
  if (containsCredentialPattern(out)) {
    out = out.replace(/(AIza[0-9A-Za-z\-_]{10,}|gsk_[0-9A-Za-z]{10,}|ghp_[0-9A-Za-z]{10,}|sk-[0-9A-Za-z]{10,}|Bearer\s+[A-Za-z0-9._\-]{10,})/g, '[REDACTED_SECRET]');
  }
  return out.trim();
}


export function hasPoisonOrCredentials(fields = []) {
  for (const raw of fields) {
    const text = String(raw || '');
    if (!text) continue;
    if (containsCredentialPattern(text)) {
      return { blocked: true, code: 'CREDENTIAL_PATTERN_FORBIDDEN', detail: 'Sensitive credentials cannot enter FRACTAL skill graphs or distillations.' };
    }
    const inj = detectPromptInjection(text);
    if (inj?.suspicious) {
      return { blocked: true, code: 'MEMORY_POISONING_PROMPT_INJECTION_BLOCKED', matches: inj.matches || [] };
    }
  }
  return { blocked: false };
}

/**
 * 1A. Pure cycle detector for the Compositional Skill Graph.
 *     Detects self-loops, direct 2-cycles, and arbitrary transitive N-cycles (A -> B -> C -> A).
 */
export function detectCircularSkillDependencies(adjacencyMap, startNodeId, proposedPrereqIds = []) {
  const start = String(startNodeId || '').trim();
  const prereqs = (Array.isArray(proposedPrereqIds) ? proposedPrereqIds : []).map((x) => String(x || '').trim()).filter(Boolean);
  if (!start || prereqs.length === 0) return { has_cycle: false, cycle_path: [] };

  // Build temporary adjacency with proposed edge(s): start -> prereq
  const graph = new Map();
  if (adjacencyMap instanceof Map) {
    for (const [k, v] of adjacencyMap.entries()) {
      graph.set(String(k), Array.isArray(v) ? v.map(String) : []);
    }
  } else if (adjacencyMap && typeof adjacencyMap === 'object') {
    for (const [k, v] of Object.entries(adjacencyMap)) {
      graph.set(String(k), Array.isArray(v) ? v.map(String) : []);
    }
  }
  const existing = graph.get(start) || [];
  graph.set(start, Array.from(new Set([...existing, ...prereqs])));

  // DFS from each proposed prereq to see if we can reach `start`
  for (const p of prereqs) {
    if (p === start) {
      return { has_cycle: true, cycle_path: [start, start] };
    }
    const visited = new Set();
    const stack = [[p, [start, p]]];
    while (stack.length > 0) {
      const [curr, path] = stack.pop();
      if (visited.has(curr)) continue;
      visited.add(curr);
      const nexts = graph.get(curr) || [];
      for (const nxt of nexts) {
        if (nxt === start) {
          return { has_cycle: true, cycle_path: [...path, start] };
        }
        if (!visited.has(nxt)) {
          stack.push([nxt, [...path, nxt]]);
        }
      }
    }
  }
  return { has_cycle: false, cycle_path: [] };
}

/**
 * 1B. Register a versioned skill node in the Compositional Skill Graph.
 *     Reuses existing OMEGA evidence ledger, strategies, experiences, and experiments.
 */
export function isHistoricalFractalSkill(id) {
  return /^FRC-HIST-/i.test(String(id || ''));
}

// A legacy VALIDATED label is not a receipt. Keep historical rows in D1, but do
// not provide them as executable skills until a trusted held-out runner exists.
