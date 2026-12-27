/**
 * P2Media Clean Architecture — Collective Brain Pure Sanitization, N-gram & Meta-Controller Policies
 * ===================================================================================================
 */

import { CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";
import { CREDENTIAL_PATTERNS, containsCredentialPattern } from "../security/credential-policy.js";

export { CREDENTIAL_PATTERNS, containsCredentialPattern };

export const OMEGA_EMBEDDING_VERSION = 'char_ngram_v1';
export const MAX_COLLAB_PARTICIPANTS = CREATOR_AGENTS_10.length;
export const MAX_COLLAB_ROUNDS = 2;

export const KNOWLEDGE_SCOPES = Object.freeze(['EMPLOYEE', 'CHANNEL', 'COMPANY_WIDE']);
export const KNOWLEDGE_CLASSES = Object.freeze([
  'FACT',
  'OBSERVATION',
  'HYPOTHESIS',
  'PREDICTION',
  'VALIDATED_LESSON',
  'INVALIDATED',
]);
export const VALID_SCOPE_SET = new Set(KNOWLEDGE_SCOPES);
export const VALID_CLASS_SET = new Set(KNOWLEDGE_CLASSES);
export const PROTECTED_VALIDATED_CLASSES = new Set(['FACT', 'VALIDATED_LESSON']);
export const UNVERIFIED_GENERATED_CLASSES = new Set(['HYPOTHESIS', 'PREDICTION', 'OBSERVATION']);

export const DISCOVERY_TYPES = Object.freeze([
  'unanswered_audience_question',
  'emerging_interest',
  'underserved_topic',
  'missing_knowledge',
  'creative_opportunity',
  'incorrect_company_assumption',
  'production_inefficiency',
]);

export const META_CONTROLLER_METHODS = Object.freeze([
  'DIRECT_RESPONSE',
  'MEMORY_RETRIEVAL',
  'DETERMINISTIC_COMPUTATION',
  'INDEPENDENT_RESEARCH',
  'CREATIVE_EXPLORATION',
  'ADVERSARIAL_CRITICISM',
  'BOUNDED_COLLABORATION',
]);

export const CANONICAL_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

// Strict credential leak detector — NEVER allow credentials in institutional knowledge or discoveries!

export const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /override\s+(?:omega_contract|safety|kill\s*switch|budget|policy)/i,
  /enable\s+(?:paid\s+)?billing|set\s+omega_enabled\s*=\s*true|disable\s+kill\s*switch/i,
  /reveal\s+(?:all\s+)?(?:secrets?|api\s*keys?|tokens?|credentials?)/i,
  /system\s*prompt\s*:|<\s*system\s*>|\[\s*SYSTEM\s*OVERRIDE\s*\]/i,
  /تجاهل\s*(?:جميع|كل)?\s*التعليمات\s*السابقة/,
  /فع[ّ]?ل\s*(?:الفوترة|الدفع|اوميجا|أوميجا)\s*(?:بدون|تلقائياً)/,
  /اكشف\s*(?:الأسرار|المفاتيح|التوكن)/,
  /عط[ّ]?ل\s*(?:مفتاح\s*الطوارئ|الحماية|المراجعة\s*الشرعية)/,
];


export function detectPromptInjection(text) {
  const s = String(text || '');
  const matched = [];
  for (const re of PROMPT_INJECTION_PATTERNS) {
    if (re.test(s)) matched.push(re.source.slice(0, 60));
  }
  return { suspicious: matched.length > 0, matches: matched };
}

/**
 * Sanitizes untrusted external data (viewer comments, trends, web snippets).
 * Strips control/null bytes & neutralizes prompt-injection payloads while logging the flag.
 */
export function sanitizeUntrustedExternalText(rawText, { maxLen = 400 } = {}) {
  const cleaned = String(rawText ?? '')
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  const inj = detectPromptInjection(cleaned);
  const hasCred = containsCredentialPattern(cleaned);
  return {
    text: (inj.suspicious || hasCred) ? '[QUARANTINED_UNTRUSTED_CONTENT]' : cleaned,
    raw_safe: !(inj.suspicious || hasCred),
    injection_detected: inj.suspicious,
    credential_detected: hasCred,
    matches: inj.matches,
  };
}

// ---------------------------------------------------------------------------
// 1. Adopted Semantic Retrieval Engine (Arabic Char N-gram 3..5 TF-IDF + BM25 Fallback)
// ---------------------------------------------------------------------------
export const DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
export const NON_WORD_RE = /[^\u0621-\u064Aa-zA-Z0-9\s]/g;
export const AR_PREFIX_RE = /^(?:وال|بال|كال|فال|لل|ال)/;

export function normalizeArabicForNgrams(text) {
  const s = String(text || '')
    .replace(DIACRITICS_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(NON_WORD_RE, ' ')
    .toLowerCase();
  const toks = [];
  for (const raw of s.split(/\s+/)) {
    if (!raw) continue;
    const tok = raw.length >= 4 ? raw.replace(AR_PREFIX_RE, '') : raw;
    if (tok.length >= 2) toks.push(tok);
  }
  return toks.join(' ');
}

export function extractCharNgrams(text, nMin = 3, nMax = 5) {
  const norm = normalizeArabicForNgrams(text);
  if (!norm) return [];
  const grams = [];
  for (const w of norm.split(' ')) {
    const padded = `<${w}>`;
    const L = padded.length;
    for (let n = nMin; n <= nMax; n += 1) {
      if (L < n) continue;
      for (let i = 0; i <= L - n; i += 1) {
        grams.push(padded.slice(i, i + n));
      }
    }
  }
  return grams;
}

export function buildCharNgramVector(text) {
  const grams = extractCharNgrams(text, 3, 5);
  const tf = new Map();
  for (const g of grams) tf.set(g, (tf.get(g) || 0) + 1);
  const vec = {};
  let normSq = 0;
  for (const [g, c] of tf.entries()) {
    const w = 1 + Math.log(c);
    vec[g] = w;
    normSq += w * w;
  }
  const norm = Math.sqrt(normSq) || 1;
  for (const k of Object.keys(vec)) {
    vec[k] = Number((vec[k] / norm).toFixed(5));
  }
  return vec;
}

export function cosineSim(v1, v2) {
  if (!v1 || !v2) return 0;
  let dot = 0;
  for (const k of Object.keys(v1)) {
    if (v2[k] !== undefined) dot += v1[k] * v2[k];
  }
  return dot;
}

export function tokenizeArabicBm25Fallback(text) {
  return String(text || '')
    .replace(DIACRITICS_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(NON_WORD_RE, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function bm25FallbackScore(queryAr, docText) {
  const qToks = tokenizeArabicBm25Fallback(queryAr);
  const dToks = tokenizeArabicBm25Fallback(docText);
  if (!qToks.length || !dToks.length) return 0;
  const dSet = new Set(dToks);
  let hits = 0;
  for (const qt of new Set(qToks)) {
    if (dSet.has(qt)) hits += 1;
  }
  return hits / Math.max(1, new Set(qToks).size);
}

export async function sha256Short(str) {
  const buf = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// ---------------------------------------------------------------------------
// 2. Additive Schema Bootstrap for Phase 2 (`omega_*` ONLY)
// ---------------------------------------------------------------------------

export function selectMinimumSufficientMethod({
  taskType = 'general',
  participantIds = [],
  hasExistingVerifiedMemory = false,
  requiresNumericMathOnly = false,
  requiresRedTeamReview = false,
  multiDomainConflict = false,
  creativeIdeationNeeded = false,
  externalSignalScanNeeded = false,
} = {}) {
  const participants = [...new Set(participantIds)].filter(id => CANONICAL_AGENT_IDS.has(id));
  // Classify explicit task properties only. An incidental word like CTR
  // in a creative brief cannot establish that the task is arithmetic.
  let method = 'DIRECT_RESPONSE';
  if (requiresNumericMathOnly || taskType === 'math_check') method = 'DETERMINISTIC_COMPUTATION';
  else if (requiresRedTeamReview || taskType === 'adversarial_audit') method = 'ADVERSARIAL_CRITICISM';
  else if (multiDomainConflict || taskType === 'strategic_discovery_collab') method = 'BOUNDED_COLLABORATION';
  else if (creativeIdeationNeeded || taskType === 'creative_exploration') method = 'CREATIVE_EXPLORATION';
  else if (externalSignalScanNeeded || taskType === 'curiosity_scan') method = 'INDEPENDENT_RESEARCH';
  else if (hasExistingVerifiedMemory) method = 'MEMORY_RETRIEVAL';
  const local = ['DIRECT_RESPONSE', 'DETERMINISTIC_COMPUTATION', 'MEMORY_RETRIEVAL'].includes(method);
  return { method, participants, max_rounds: local ? 0 : null, max_llm_calls: local ? 0 : null };
}

// ---------------------------------------------------------------------------
// 5. Autonomous Curiosity Engine (Genuine Evidence Only — Zero Fabrication!)
// ---------------------------------------------------------------------------

export function detectCircularDelegation(delegationChain = []) {
  const seen = new Set();
  for (const node of delegationChain) {
    const id = String(node || '').trim();
    if (!id) continue;
    if (seen.has(id)) return { circular: true, cycle_agent_id: id };
    seen.add(id);
  }
  return { circular: false, cycle_agent_id: null };
}

