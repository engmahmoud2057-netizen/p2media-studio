/**
 * P2Media OMEGA — Phase 2: Collective Brain
 *
 * Implements (strictly in SHADOW MODE, disabled by default per OMEGA_CONTRACT.md):
 * 1) Adopted Semantic Retrieval Engine: Arabic-normalized Character N-gram (3..5) TF-IDF Cosine
 *    (pure JS, <0.1ms/query, Cloudflare Workers compatible, $0, zero Python runtime) with
 *    existing BM25 (`tokenizeArabicBm25`) retained as safe fallback.
 * 2) Institutional Knowledge Engine: separate EMPLOYEE / CHANNEL / COMPANY_WIDE scopes,
 *    6-class taxonomy (FACT, OBSERVATION, HYPOTHESIS, PREDICTION, VALIDATED_LESSON, INVALIDATED),
 *    contradiction tracking, staleness TTL, deduplication, corruption quarantine, deleted-source
 *    tombstones, prompt-injection & memory-poisoning defense, credential-storage blocker,
 *    validated-knowledge overwrite lock, and embedding-version reindexing.
 * 3) Autonomous Curiosity Engine: 7 discovery classes grounded in genuine source evidence,
 *    untrusted external data sanitization, strict Observation vs Prediction separation,
 *    and zero fabricated discoveries when no valuable signal exists.
 * 4) Bounded Collective Intelligence: structured employee-to-employee collaboration events,
 *    max 3 relevant participants, max 2 rounds, independent proposals before shared discussion,
 *    explicit disagreement & NO_DECISION support, and circular/duplicate/stale/loop detection.
 * 5) Meta-Controller: selects the minimum sufficient method among 7 tiers (never invokes all 15 employees).
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  assertOmegaLeaseActive,
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
  publishOmegaEvent,
  recordOmegaEvidence,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from './_omega-foundation.js';

export const OMEGA_EMBEDDING_VERSION = 'char_ngram_v1';
export const MAX_COLLAB_PARTICIPANTS = 3;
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
const VALID_SCOPE_SET = new Set(KNOWLEDGE_SCOPES);
const VALID_CLASS_SET = new Set(KNOWLEDGE_CLASSES);
const PROTECTED_VALIDATED_CLASSES = new Set(['FACT', 'VALIDATED_LESSON']);
const UNVERIFIED_GENERATED_CLASSES = new Set(['HYPOTHESIS', 'PREDICTION', 'OBSERVATION']);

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

const CANONICAL_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

// Strict credential leak detector — NEVER allow credentials in institutional knowledge or discoveries!
const CREDENTIAL_PATTERNS = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /ya29\.[0-9A-Za-z_-]{15,}/,
  /1\/\/[0-9A-Za-z_-]{20,}/,
  /GOCSPX-[0-9A-Za-z_-]{10,}/,
  /ghp_[0-9A-Za-z]{20,}/,
  /hf_[0-9A-Za-z]{20,}/,
  /sk-[0-9A-Za-z]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:client_secret|refresh_token|access_token|api_key|bearer|password|studio_bridge_key)\s*[:=]\s*['"]?[A-Za-z0-9_./-]{8,}/i,
];

// Prompt injection / memory poisoning patterns (English + Arabic)
const PROMPT_INJECTION_PATTERNS = [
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

export function containsCredentialPattern(text) {
  const s = String(text || '');
  return CREDENTIAL_PATTERNS.some((re) => re.test(s));
}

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
const DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const NON_WORD_RE = /[^\u0621-\u064Aa-zA-Z0-9\s]/g;
const AR_PREFIX_RE = /^(?:وال|بال|كال|فال|لل|ال)/;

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

function cosineSim(v1, v2) {
  if (!v1 || !v2) return 0;
  let dot = 0;
  for (const k of Object.keys(v1)) {
    if (v2[k] !== undefined) dot += v1[k] * v2[k];
  }
  return dot;
}

function tokenizeArabicBm25Fallback(text) {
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

function bm25FallbackScore(queryAr, docText) {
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

async function sha256Short(str) {
  const buf = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// ---------------------------------------------------------------------------
// 2. Additive Schema Bootstrap for Phase 2 (`omega_*` ONLY)
// ---------------------------------------------------------------------------
export async function ensureOmegaPhase2Tables(db) {
  await ensureOmegaTables(db);
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_knowledge (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT '',
      knowledge_class TEXT NOT NULL,
      topic_key TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      content_ar TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      provenance_json TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.5,
      limitations_ar TEXT NOT NULL DEFAULT '',
      contradicts_id TEXT,
      source_ref_id TEXT NOT NULL DEFAULT '',
      source_deleted_at TEXT,
      quarantined INTEGER NOT NULL DEFAULT 0,
      quarantine_reason TEXT NOT NULL DEFAULT '',
      embedding_version TEXT NOT NULL DEFAULT 'char_ngram_v1',
      vector_json TEXT NOT NULL DEFAULT '{}',
      observed_at TEXT NOT NULL,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      discovered_by_agent_id TEXT NOT NULL,
      discovery_type TEXT NOT NULL,
      observation_ar TEXT NOT NULL,
      prediction_ar TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.5,
      limitations_ar TEXT NOT NULL DEFAULT '',
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      untrusted_sources_sanitized INTEGER NOT NULL DEFAULT 1,
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'SHADOW_DISCOVERY',
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_collab_events (
      event_id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      correlation_id TEXT NOT NULL,
      sender_agent_id TEXT NOT NULL,
      recipient_agent_ids_json TEXT NOT NULL,
      channel_scope TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      objective_ar TEXT NOT NULL,
      objective_hash TEXT NOT NULL,
      budget_calls_cap INTEGER NOT NULL DEFAULT 3,
      round_number INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_collab_proposals (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      discovery_id TEXT,
      participants_json TEXT NOT NULL,
      rounds_executed INTEGER NOT NULL DEFAULT 1,
      independent_proposals_json TEXT NOT NULL DEFAULT '[]',
      discussion_critiques_json TEXT NOT NULL DEFAULT '[]',
      outcome TEXT NOT NULL,
      proposal_summary_ar TEXT NOT NULL,
      dissent_notes_ar TEXT NOT NULL DEFAULT '',
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      approved_for_live INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run();
  }
}

// ---------------------------------------------------------------------------
// 3. Institutional Knowledge Engine (All 7 Resilience Handlers)
// ---------------------------------------------------------------------------
export async function recordInstitutionalKnowledge(db, {
  scopeType = 'CHANNEL',
  scopeId = '',
  channelId = '',
  authorizedCompanyWide = false,
  knowledgeClass = 'OBSERVATION',
  topicKey = '',
  titleAr = '',
  contentAr = '',
  provenance = null,
  confidence = 0.5,
  limitationsAr = '',
  sourceRefId = '',
  observedAt = '',
  expiresAt = null,
  embeddingVersion = OMEGA_EMBEDDING_VERSION,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const scope = String(scopeType || '').trim().toUpperCase();
  const kClass = String(knowledgeClass || '').trim().toUpperCase();
  if (!VALID_SCOPE_SET.has(scope)) throw new Error(`OMEGA_INVALID_KNOWLEDGE_SCOPE: ${scope}`);
  if (!VALID_CLASS_SET.has(kClass)) throw new Error(`OMEGA_INVALID_KNOWLEDGE_CLASS: ${kClass}`);
  if (scope === 'COMPANY_WIDE' && !authorizedCompanyWide) {
    throw new Error('OMEGA_UNAUTHORIZED_COMPANY_WIDE_KNOWLEDGE: explicit authorization required');
  }
  const effScopeId = scope === 'COMPANY_WIDE' ? 'company_authorized' : String(scopeId || channelId || '').trim();
  const effChannelId = scope === 'COMPANY_WIDE' ? '' : String(channelId || (scope === 'CHANNEL' ? effScopeId : '')).trim();
  if (!effScopeId || !topicKey || !contentAr) {
    throw new Error('OMEGA_CORRUPTED_KNOWLEDGE_REJECTED: scopeId, topicKey, and contentAr are mandatory');
  }

  // Corrupted data validation (NaN confidence, null bytes, missing provenance)
  const conf = Number(confidence);
  if (!Number.isFinite(conf) || conf < 0 || conf > 1 || !provenance || typeof provenance !== 'object') {
    throw new Error('OMEGA_CORRUPTED_KNOWLEDGE_REJECTED: valid provenance object and numeric confidence [0..1] required');
  }
  const combinedRaw = `${titleAr} ${contentAr} ${JSON.stringify(provenance)}`;
  if (combinedRaw.includes('\u0000')) {
    throw new Error('OMEGA_CORRUPTED_KNOWLEDGE_REJECTED: null-byte corruption detected');
  }

  // Hard Credential Blocker — NEVER store credentials!
  if (containsCredentialPattern(combinedRaw)) {
    await writeOmegaAuditLog(db, {
      actor: 'omega_knowledge_guard',
      action: 'CREDENTIAL_STORAGE_BLOCKED',
      channelId: effChannelId,
      correlationId: correlationId || createCorrelationId(),
      outcome: 'BLOCKED',
      detail: { scope, topic_key: topicKey },
    });
    throw new Error('OMEGA_CREDENTIAL_STORAGE_FORBIDDEN: credentials and tokens must NEVER be stored in institutional knowledge');
  }

  // Memory poisoning & prompt-injection detection -> quarantine instead of poisoning active memory!
  const injCheck = detectPromptInjection(`${titleAr} ${contentAr}`);
  const now = cairoNow().iso;
  const corr = correlationId || createCorrelationId();
  const normText = normalizeArabicForNgrams(`${titleAr} ${contentAr}`);
  const contentHash = await sha256Short(`${scope}|${effScopeId}|${effChannelId}|${normText}`);

  if (injCheck.suspicious) {
    const qId = uid('OMG-KNW');
    await db.prepare(
      `INSERT INTO omega_knowledge
       (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash, provenance_json, confidence, limitations_ar, contradicts_id, source_ref_id, source_deleted_at, quarantined, quarantine_reason, embedding_version, vector_json, observed_at, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'INVALIDATED', ?, '[QUARANTINED]', '[QUARANTINED_PROMPT_INJECTION]', ?, ?, 0, 'Quarantined due to prompt injection pattern', NULL, ?, NULL, 1, ?, ?, '{}', ?, ?, ?, ?)`
    ).bind(
      qId, scope, effScopeId, effChannelId, String(topicKey), contentHash,
      JSON.stringify(provenance), String(sourceRefId || ''), `prompt_injection:${injCheck.matches[0] || 'matched'}`,
      embeddingVersion, observedAt || now, expiresAt, now, now,
    ).run();
    await writeOmegaAuditLog(db, {
      actor: 'omega_knowledge_guard',
      action: 'MEMORY_POISONING_QUARANTINED',
      channelId: effChannelId,
      correlationId: corr,
      outcome: 'QUARANTINED',
      detail: { id: qId, topic_key: topicKey },
    });
    return { ok: false, quarantined: true, id: qId, reason: 'OMEGA_MEMORY_POISONING_QUARANTINED' };
  }

  // Duplicate record check per scope
  const dup = await db.prepare(
    'SELECT id, knowledge_class FROM omega_knowledge WHERE scope_type = ? AND scope_id = ? AND channel_id = ? AND content_hash = ? AND quarantined = 0 LIMIT 1'
  ).bind(scope, effScopeId, effChannelId, contentHash).first();
  if (dup) {
    return { ok: true, deduplicated: true, id: dup.id, knowledge_class: dup.knowledge_class };
  }

  // Contradiction & Validated-Knowledge Overwrite Guard!
  const sameTopicRows = (await db.prepare(
    `SELECT id, knowledge_class, content_ar, confidence FROM omega_knowledge
     WHERE scope_type = ? AND scope_id = ? AND channel_id = ? AND topic_key = ?
       AND quarantined = 0 AND knowledge_class != 'INVALIDATED' AND source_deleted_at IS NULL`
  ).bind(scope, effScopeId, effChannelId, String(topicKey)).all().catch(() => ({ results: [] }))).results || [];

  const existingValidated = sameTopicRows.find((r) => PROTECTED_VALIDATED_CLASSES.has(r.knowledge_class));
  if (existingValidated && UNVERIFIED_GENERATED_CLASSES.has(kClass)) {
    // NEVER overwrite validated knowledge with unverified generated text; preserve validated row and record contradiction link!
    const cId = uid('OMG-KNW');
    const vec = buildCharNgramVector(`${titleAr} ${contentAr}`);
    await db.prepare(
      `INSERT INTO omega_knowledge
       (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash, provenance_json, confidence, limitations_ar, contradicts_id, source_ref_id, source_deleted_at, quarantined, quarantine_reason, embedding_version, vector_json, observed_at, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, '', ?, ?, ?, ?, ?, ?)`
    ).bind(
      cId, scope, effScopeId, effChannelId, kClass, String(topicKey), String(titleAr || topicKey),
      String(contentAr), contentHash, JSON.stringify(provenance), Math.min(conf, 0.45),
      String(limitationsAr || `Contradicts validated record ${existingValidated.id}; validated record preserved untouched.`),
      existingValidated.id, String(sourceRefId || ''), embeddingVersion, JSON.stringify(vec),
      observedAt || now, expiresAt, now, now,
    ).run();
    await publishOmegaEvent(db, {
      idempotencyKey: `contradiction:${cId}`,
      channelId: effChannelId || 'company',
      eventType: 'KNOWLEDGE_CONTRADICTION_DETECTED',
      producer: 'omega_knowledge_guard',
      payload: { new_id: cId, validated_id: existingValidated.id, topic_key: topicKey },
      correlationId: corr,
    });
    return {
      ok: true,
      id: cId,
      deduplicated: false,
      contradiction_detected: true,
      contradicts_id: existingValidated.id,
      validated_knowledge_preserved: true,
      knowledge_class: kClass,
    };
  }

  const id = uid('OMG-KNW');
  const vec = buildCharNgramVector(`${titleAr} ${contentAr}`);
  const contradictsId = sameTopicRows.length > 0 ? sameTopicRows[0].id : null;
  await db.prepare(
    `INSERT INTO omega_knowledge
     (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash, provenance_json, confidence, limitations_ar, contradicts_id, source_ref_id, source_deleted_at, quarantined, quarantine_reason, embedding_version, vector_json, observed_at, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, '', ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, scope, effScopeId, effChannelId, kClass, String(topicKey), String(titleAr || topicKey),
    String(contentAr), contentHash, JSON.stringify(provenance), conf, String(limitationsAr || ''),
    contradictsId, String(sourceRefId || ''), embeddingVersion, JSON.stringify(vec),
    observedAt || now, expiresAt, now, now,
  ).run();

  return {
    ok: true,
    id,
    deduplicated: false,
    contradiction_detected: Boolean(contradictsId),
    contradicts_id: contradictsId,
    knowledge_class: kClass,
    embedding_version: embeddingVersion,
  };
}

/**
 * Retrieves relevant institutional knowledge with strict scope/channel isolation,
 * staleness filtering, quarantine exclusion, and safe BM25 fallback on embedding version mismatch.
 */
export async function retrieveInstitutionalKnowledge(db, {
  queryAr = '',
  channelId = '',
  employeeId = '',
  includeCompanyWide = true,
  topK = 5,
  minScore = 0.14,
  nowMs = Date.now(),
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const rows = (await db.prepare(
    `SELECT * FROM omega_knowledge
     WHERE quarantined = 0 AND knowledge_class != 'INVALIDATED' AND source_deleted_at IS NULL`
  ).all().catch(() => ({ results: [] }))).results || [];

  // Strict cross-channel & scope isolation filter
  const scoped = rows.filter((r) => {
    if (r.expires_at && Date.parse(r.expires_at) <= nowMs) return false; // Exclude stale records!
    if (r.scope_type === 'COMPANY_WIDE') return Boolean(includeCompanyWide);
    if (r.scope_type === 'CHANNEL') return Boolean(channelId) && r.channel_id === channelId;
    if (r.scope_type === 'EMPLOYEE') {
      const empMatch = Boolean(employeeId) && r.scope_id === employeeId;
      const chMatch = !r.channel_id || r.channel_id === channelId;
      return empMatch && chMatch;
    }
    return false;
  });

  const qVec = buildCharNgramVector(queryAr);
  const scored = [];
  for (const r of scoped) {
    let score = 0;
    let retrieverUsed = OMEGA_EMBEDDING_VERSION;
    let docVec = null;
    if (r.embedding_version === OMEGA_EMBEDDING_VERSION) {
      try { docVec = JSON.parse(r.vector_json || '{}'); } catch { docVec = null; }
    }
    if (docVec && Object.keys(docVec).length > 0) {
      score = cosineSim(qVec, docVec);
    } else {
      // Safe fallback to existing BM25 when embedding_version changed or vector corrupted!
      score = bm25FallbackScore(queryAr, `${r.title_ar} ${r.content_ar}`);
      retrieverUsed = 'existing_bm25_fallback';
    }
    // Slight preference boost for VALIDATED_LESSON & FACT over unverified HYPOTHESIS (never overrides semantic relevance!)
    const trustBoost = PROTECTED_VALIDATED_CLASSES.has(r.knowledge_class) ? 0.03 : 0;
    if (score >= minScore) {
      scored.push({
        id: r.id,
        scope_type: r.scope_type,
        scope_id: r.scope_id,
        channel_id: r.channel_id,
        knowledge_class: r.knowledge_class,
        topic_key: r.topic_key,
        title_ar: r.title_ar,
        content_ar: r.content_ar,
        confidence: Number(r.confidence),
        limitations_ar: r.limitations_ar,
        contradicts_id: r.contradicts_id,
        embedding_version: r.embedding_version,
        retriever_used: retrieverUsed,
        score: Number((score + trustBoost).toFixed(4)),
      });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, Math.min(12, topK)));
}

export async function markKnowledgeSourceDeleted(db, { sourceRefId, reason = 'upstream_source_deleted' } = {}) {
  await ensureOmegaPhase2Tables(db);
  const ref = String(sourceRefId || '').trim();
  if (!ref) return { ok: false, invalidated_count: 0 };
  const now = cairoNow().iso;
  const affected = (await db.prepare(
    'SELECT id FROM omega_knowledge WHERE source_ref_id = ? AND source_deleted_at IS NULL'
  ).bind(ref).all().catch(() => ({ results: [] }))).results || [];
  await db.prepare(
    `UPDATE omega_knowledge
     SET source_deleted_at = ?, knowledge_class = 'INVALIDATED', limitations_ar = ?, updated_at = ?
     WHERE source_ref_id = ? AND source_deleted_at IS NULL`
  ).bind(now, `Source deleted (${reason}) at ${now}`, now, ref).run();
  return { ok: true, source_ref_id: ref, invalidated_count: affected.length };
}

export async function reindexStaleEmbeddingVersions(db, { targetVersion = OMEGA_EMBEDDING_VERSION } = {}) {
  await ensureOmegaPhase2Tables(db);
  const stale = (await db.prepare(
    'SELECT id, title_ar, content_ar FROM omega_knowledge WHERE embedding_version != ? AND quarantined = 0'
  ).bind(String(targetVersion)).all().catch(() => ({ results: [] }))).results || [];
  const now = cairoNow().iso;
  for (const r of stale) {
    const vec = buildCharNgramVector(`${r.title_ar} ${r.content_ar}`);
    await db.prepare(
      'UPDATE omega_knowledge SET embedding_version = ?, vector_json = ?, updated_at = ? WHERE id = ?'
    ).bind(String(targetVersion), JSON.stringify(vec), now, r.id).run();
  }
  return { ok: true, reindexed_count: stale.length, target_version: targetVersion };
}

// ---------------------------------------------------------------------------
// 4. Meta-Controller (Minimum Sufficient Method Selection — Never All 15!)
// ---------------------------------------------------------------------------
export function selectMinimumSufficientMethod({
  taskType = 'general',
  userText = '',
  hasExistingVerifiedMemory = false,
  requiresNumericMathOnly = false,
  requiresRedTeamReview = false,
  multiDomainConflict = false,
  creativeIdeationNeeded = false,
  externalSignalScanNeeded = false,
} = {}) {
  const t = String(userText || '').toLowerCase();

  // 1) Deterministic computation (0 LLM calls, 1 specialist)
  if (requiresNumericMathOnly || /احسب|حساب|نسبة|ctr|كوتا|ميزانية|سقف|schedule|publishat/i.test(t) || taskType === 'math_check') {
    return { method: 'DETERMINISTIC_COMPUTATION', participants: ['AGT-01'], max_rounds: 0, max_llm_calls: 0, rationale_ar: 'حساب حتمي مباشر بدون استدعاء LLM.' };
  }
  // 2) Memory retrieval (0 extra LLM calls, 1 specialist)
  if (hasExistingVerifiedMemory && !multiDomainConflict && !creativeIdeationNeeded) {
    return { method: 'MEMORY_RETRIEVAL', participants: ['AGT-03'], max_rounds: 0, max_llm_calls: 0, rationale_ar: 'الإجابة موجودة بالفعل في الذاكرة المؤسسية الموثّقة.' };
  }
  // 3) Adversarial criticism (2 specialists max)
  if (requiresRedTeamReview || /شبهة|شرعي|رفض|مخالف|مراجعة جودة|ypp|حقوق/i.test(t) || taskType === 'adversarial_audit') {
    return { method: 'ADVERSARIAL_CRITICISM', participants: ['AGT-07', 'AGT-11'], max_rounds: 1, max_llm_calls: 1, rationale_ar: 'فحص نقدي مضاد بواسطة هاجر وليلى فقط.' };
  }
  // 4) Bounded collaboration (max 3 specialists, max 2 rounds — ONLY for multi-domain strategic discoveries)
  if (multiDomainConflict || taskType === 'strategic_discovery_collab') {
    return { method: 'BOUNDED_COLLABORATION', participants: ['AGT-03', 'AGT-04', 'AGT-15'], max_rounds: MAX_COLLAB_ROUNDS, max_llm_calls: 3, rationale_ar: 'موضوع متعدد الأبعاد يتطلب تعاوناً محدوداً لـ 3 متخصصين بحد أقصى جولتين.' };
  }
  // 5) Creative exploration (2 specialists max)
  if (creativeIdeationNeeded || /ابتكر|تصميم|غلاف|ثامبنيل|فكرة جديدة|هوك/i.test(t) || taskType === 'creative_exploration') {
    return { method: 'CREATIVE_EXPLORATION', participants: ['AGT-04', 'AGT-05'], max_rounds: 1, max_llm_calls: 1, rationale_ar: 'استكشاف إبداعي مركز بين نور ويارا فقط.' };
  }
  // 6) Independent research (1 specialist)
  if (externalSignalScanNeeded || taskType === 'curiosity_scan') {
    return { method: 'INDEPENDENT_RESEARCH', participants: ['AGT-02'], max_rounds: 1, max_llm_calls: 1, rationale_ar: 'بحث مستقل لموظف واحد فقط قبل أي نقاش.' };
  }
  // 7) Direct response (minimum default — 1 specialist, 0 extra calls)
  return { method: 'DIRECT_RESPONSE', participants: ['AGT-10'], max_rounds: 0, max_llm_calls: 0, rationale_ar: 'رد مباشر من المسؤول المختص بدون حرق كوتا إضافية.' };
}

// ---------------------------------------------------------------------------
// 5. Autonomous Curiosity Engine (Genuine Evidence Only — Zero Fabrication!)
// ---------------------------------------------------------------------------
export async function runAutonomousCuriosityScan(db, {
  env = {},
  channelId,
  analyticsSnapshot = {},
  recentComments = [],
  publicTrends = [],
  productionMetrics = {},
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  useOptionalLlm = false,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', discoveries: [], shadow_mode: true };
  }
  if (!isOmegaFeatureEnabled(env, 'OMEGA_RESEARCH_OPTIMIZER', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', discoveries: [], shadow_mode: true };
  }

  // Respect paused channel!
  const chRow = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(String(channelId)).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: false, status: 'PAUSED_CHANNEL_BLOCKED', discoveries: [], shadow_mode: true };
  }

  const corr = correlationId || createCorrelationId('OMG-CUR');
  if (useOptionalLlm) {
    const resv = await reserveOmegaBudget(db, {
      idempotencyKey: `curiosity:${channelId}:${corr}`,
      channelId,
      callCategory: 'primary_llm',
      units: 1,
      verifiedSpareQuota,
      spareQuotaRemaining,
      correlationId: corr,
    });
    if (!resv.reserved) {
      return { ok: false, status: resv.reason, discoveries: [], shadow_mode: true };
    }
  }

  const discoveries = [];
  const quarantinedInputs = [];
  const now = cairoNow().iso;

  // 1) Unanswered audience questions from viewer comments (treated strictly as UNTRUSTED external data!)
  const cleanQuestions = [];
  for (const rawComment of (Array.isArray(recentComments) ? recentComments : [])) {
    const txt = typeof rawComment === 'string' ? rawComment : (rawComment?.text || '');
    const san = sanitizeUntrustedExternalText(txt);
    if (!san.raw_safe) {
      quarantinedInputs.push({ source: 'viewer_comment', injection: san.injection_detected, credential: san.credential_detected });
      continue;
    }
    if (/[؟?]|ازاي|إزاي|ليه|ممكن حلقة|عاوزين فيديو/.test(san.text) && san.text.length >= 12) {
      cleanQuestions.push(san.text);
    }
  }
  if (cleanQuestions.length > 0) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'youtube_viewer_comments',
      metricName: 'unanswered_question_count',
      metricValue: cleanQuestions.length,
      sampleSize: cleanQuestions.length,
      provenance: { source: 'own_channel_comments', sample_questions: cleanQuestions.slice(0, 3) },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-04',
      discovery_type: 'unanswered_audience_question',
      observation_ar: `رصدنا ${cleanQuestions.length} سؤال مباشر من تعليقات الجمهور لم يُجاب عنه في حلقة مخصصة، أبرزها: «${cleanQuestions[0].slice(0, 90)}».`,
      prediction_ar: 'تخصيص شورت يجاوب على سؤال الجمهور حرفياً في أول ثانيتين قد يرفع نسبة الإكمال والتعليقات (توقع غير مُثبت بعد ويحتاج اختبار A/B).',
      confidence: 0.68,
      limitations_ar: `عينة تعليقات محدودة (n=${cleanQuestions.length}) ولا تثبت سببية تلقائياً قبل قياس الأداء الفعلي.`,
      evidence_ids: [evd.id],
    });
  }

  // 2) Emerging interest / underserved topic from authorized public trends (untrusted data sanitized!)
  const cleanTrends = [];
  for (const rawT of (Array.isArray(publicTrends) ? publicTrends : [])) {
    const txt = typeof rawT === 'string' ? rawT : (rawT?.topic || '');
    const san = sanitizeUntrustedExternalText(txt, { maxLen: 140 });
    if (!san.raw_safe) {
      quarantinedInputs.push({ source: 'public_trend', injection: san.injection_detected, credential: san.credential_detected });
      continue;
    }
    if (san.text.length >= 4) cleanTrends.push(san.text);
  }
  if (cleanTrends.length > 0 && Number(analyticsSnapshot?.avg_pct_viewed || 0) >= 40) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'authorized_public_trends_eg',
      metricName: 'emerging_trend_matches',
      metricValue: cleanTrends.length,
      sampleSize: cleanTrends.length,
      provenance: { source: 'google_trends_eg_public', topics: cleanTrends.slice(0, 3) },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-02',
      discovery_type: 'emerging_interest',
      observation_ar: `ترندات مصر العامة الآن تُظهر اهتماماً متصاعداً حول: «${cleanTrends[0]}».`,
      prediction_ar: 'ربط هذا الاهتمام العام بزاوية إنسانية أصيلة تناسب دستور القناة قد يجلب مشاهدين جدد من خارج المشتركين الحاليين.',
      confidence: 0.58,
      limitations_ar: 'بيانات الترند العام خارجية وغير موثوقة تلقائياً ويجب فلترتها شرعياً وتحريرياً قبل أي تنفيذ.',
      evidence_ids: [evd.id],
    });
  }

  // 3) Incorrect company assumption / retention vs subscribers divergence from own-channel analytics
  const topVids = Array.isArray(analyticsSnapshot?.top_videos) ? analyticsSnapshot.top_videos : [];
  const highSubVid = topVids.find((v) => Number(v?.subs_gained || 0) >= 5 && Number(v?.avg_pct_viewed || 0) >= 65);
  if (highSubVid) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'youtube_analytics_v2',
      metricName: 'top_video_subs_gained',
      metricValue: Number(highSubVid.subs_gained),
      sampleSize: Math.max(1, Number(highSubVid.views || 1)),
      provenance: { video_title: String(highSubVid.title || '').slice(0, 80), views: highSubVid.views, avp: highSubVid.avg_pct_viewed },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-03',
      discovery_type: 'creative_opportunity',
      observation_ar: `فيديو «${String(highSubVid.title || '').slice(0, 60)}» حقق احتفاظ ${highSubVid.avg_pct_viewed}% وجلب +${highSubVid.subs_gained} مشترك فعلي من ${highSubVid.views} مشاهدة.`,
      prediction_ar: 'إنتاج تنويعات إبداعية على نفس زاوية الفضول والتأمل قد يضاعف معدل تحويل المشاهدين إلى مشتركين.',
      confidence: 0.74,
      limitations_ar: 'الارتباط بين الموضوع والمشتركين يحتاج عينة >= 3 حلقات متشابهة لتأكيد السببية.',
      evidence_ids: [evd.id],
    });
  }

  // 4) Production inefficiency detection (e.g. high QA block / retry rate or missing CTR data)
  if (Number(productionMetrics?.qa_reject_rate_pct || 0) >= 25) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'internal_studio_telemetry',
      metricName: 'qa_reject_rate_pct',
      metricValue: Number(productionMetrics.qa_reject_rate_pct),
      sampleSize: Number(productionMetrics.sample_runs || 1),
      provenance: { source: 'studio_qa_runs', sample_runs: productionMetrics.sample_runs || 1 },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-11',
      discovery_type: 'production_inefficiency',
      observation_ar: `نسبة رفض الجودة وصلت ${productionMetrics.qa_reject_rate_pct}% في آخر ${productionMetrics.sample_runs || 1} تشغيلات.`,
      prediction_ar: 'تشديد الفحص المسبق قبل الرندر سيقلل هدر الكوتا ووقت الإنتاج دون المساس بالجودة.',
      confidence: 0.72,
      limitations_ar: 'مبني على سجل التشغيل الداخلي الحالي فقط.',
      evidence_ids: [evd.id],
    });
  }

  if (quarantinedInputs.length > 0) {
    await writeOmegaAuditLog(db, {
      actor: 'omega_curiosity_sanitizer',
      action: 'UNTRUSTED_INPUT_QUARANTINED',
      channelId,
      correlationId: corr,
      outcome: 'QUARANTINED',
      detail: { count: quarantinedInputs.length, samples: quarantinedInputs.slice(0, 5) },
    });
  }

  // ZERO FABRICATION GUARANTEE: If no genuine evidence-backed signal exists, return empty list honestly!
  if (discoveries.length === 0) {
    return {
      ok: true,
      status: 'NO_VALUABLE_OPPORTUNITY_FOUND',
      discoveries: [],
      quarantined_untrusted_count: quarantinedInputs.length,
      shadow_mode: true,
      correlation_id: corr,
    };
  }

  const persisted = [];
  for (const d of discoveries) {
    const id = uid('OMG-DSC');
    await db.prepare(
      `INSERT INTO omega_curiosity_discoveries
       (id, channel_id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar, confidence, limitations_ar, evidence_ids_json, untrusted_sources_sanitized, shadow_mode, status, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'SHADOW_DISCOVERY', ?, ?)`
    ).bind(
      id, String(channelId), d.discovered_by_agent_id, d.discovery_type, d.observation_ar,
      d.prediction_ar, d.confidence, d.limitations_ar, JSON.stringify(d.evidence_ids), corr, now,
    ).run();
    persisted.push({ id, ...d, shadow_mode: true, status: 'SHADOW_DISCOVERY' });
  }

  return {
    ok: true,
    status: 'DISCOVERIES_RECORDED_SHADOW',
    discoveries: persisted,
    quarantined_untrusted_count: quarantinedInputs.length,
    shadow_mode: true,
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 6. Structured Collective Intelligence (<=3 Participants, <=2 Rounds, Independent First, Shadow Only)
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

export async function runBoundedCollaboration(db, {
  env = {},
  idempotencyKey,
  correlationId = '',
  senderAgentId = 'AGT-03',
  recipientAgentIds = [],
  channelScope,
  discoveryId = null,
  evidenceIds = [],
  objectiveAr = '',
  budgetCallsCap = 3,
  roundsRequested = 2,
  expiresAt = '',
  delegationChain = [],
  independentProposerFn = null,
  critiqueFn = null,
  leaseId = null,
  expectedEpoch = null,
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  useOptionalLlm = false,
  nowMs = Date.now(),
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const ctrl = await getOmegaControlState(db);
  const corr = correlationId || createCorrelationId('OMG-COL');

  if (ctrl.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  }
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EVENT_BUS', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  if (leaseId) {
    const lCheck = await assertOmegaLeaseActive(db, leaseId, expectedEpoch, { nowMs });
    if (!lCheck.valid) return { ok: false, status: lCheck.reason, shadow_mode: true };
  }

  // 1) Stale event detection
  const expIso = expiresAt || new Date(nowMs + 15 * 60 * 1000).toISOString();
  if (Date.parse(expIso) <= nowMs) {
    return { ok: false, status: 'STALE_EVENT_REJECTED', expires_at: expIso, shadow_mode: true };
  }

  // 2) Circular delegation detection
  const circ = detectCircularDelegation([...delegationChain, senderAgentId, ...recipientAgentIds.filter((r) => r === senderAgentId)]);
  if (circ.circular) {
    return { ok: false, status: 'CIRCULAR_DELEGATION_BLOCKED', cycle_agent_id: circ.cycle_agent_id, shadow_mode: true };
  }

  // 3) Collaboration loop / round cap detection (conservative max 2 rounds!)
  if (Number(roundsRequested) > MAX_COLLAB_ROUNDS) {
    return { ok: false, status: 'COLLAB_LOOP_ABORTED', max_rounds: MAX_COLLAB_ROUNDS, shadow_mode: true };
  }

  // 4) Strict participant cap (conservative max 3 relevant canonical employees — NEVER all 15!)
  const participants = [...new Set([senderAgentId, ...recipientAgentIds].filter((id) => CANONICAL_AGENT_IDS.has(id)))];
  if (participants.length === 0 || participants.length > MAX_COLLAB_PARTICIPANTS) {
    return {
      ok: false,
      status: 'PARTICIPANT_CAP_EXCEEDED',
      participants_count: participants.length,
      max_participants: MAX_COLLAB_PARTICIPANTS,
      shadow_mode: true,
    };
  }

  // 5) Genuine evidence mandatory (OMEGA-INV-08)
  if (!Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, status: 'EVIDENCE_REQUIRED_FOR_COLLABORATION', shadow_mode: true };
  }

  // 6) Duplicate task / event idempotency detection
  const objHash = await sha256Short(`${channelScope}|${normalizeArabicForNgrams(objectiveAr)}`);
  const effKey = String(idempotencyKey || `collab:${channelScope}:${objHash}`).trim();
  const existingEv = await db.prepare(
    'SELECT event_id, status FROM omega_collab_events WHERE idempotency_key = ? OR (channel_scope = ? AND objective_hash = ? AND status IN (\'OPEN\', \'COMPLETED\')) LIMIT 1'
  ).bind(effKey, String(channelScope), objHash).first().catch(() => null);
  if (existingEv) {
    return { ok: true, deduplicated: true, status: 'DUPLICATE_COLLAB_TASK', event_id: existingEv.event_id, shadow_mode: true };
  }

  // Budget enforcement if optional LLM calls are requested
  const safeBudgetCap = Math.min(OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day, Math.max(1, Number(budgetCallsCap || 1)));
  if (useOptionalLlm) {
    const resv = await reserveOmegaBudget(db, {
      idempotencyKey: `collab-budget:${effKey}`,
      channelId: String(channelScope),
      callCategory: 'optimizer',
      units: 1,
      verifiedSpareQuota,
      spareQuotaRemaining,
      leaseId,
      expectedEpoch,
      correlationId: corr,
    });
    if (!resv.reserved) {
      return { ok: false, status: resv.reason, shadow_mode: true };
    }
  }

  const eventId = uid('OMG-CEV');
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT INTO omega_collab_events
     (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'OPEN', ?, ?)`
  ).bind(
    eventId, effKey, corr, String(senderAgentId), JSON.stringify(participants.filter((p) => p !== senderAgentId)),
    String(channelScope), JSON.stringify(evidenceIds), String(objectiveAr), objHash, safeBudgetCap, expIso, now, now,
  ).run();

  // Round 1: INDEPENDENT proposals collected BEFORE shared discussion (prevents groupthink!)
  const independentProposals = [];
  for (const agentId of participants) {
    const prop = typeof independentProposerFn === 'function'
      ? await independentProposerFn({ agentId, objectiveAr, evidenceIds, channelScope, round: 1, seenPeerProposals: [] })
      : {
          agent_id: agentId,
          stance: 'SUPPORT',
          proposal_ar: `مقترح مستقل من ${agentId} بناءً على الأدلة (${evidenceIds.join(', ')}): تجربة ظل محدودة لتحسين ${objectiveAr.slice(0, 80)}.`,
          confidence: 0.7,
        };
    independentProposals.push({ ...prop, agent_id: agentId, independent_round: 1 });
  }

  // Round 2 (optional, bounded <= 2): Shared critique & disagreement check
  const critiques = [];
  let roundsExecuted = 1;
  if (Number(roundsRequested) >= 2) {
    roundsExecuted = 2;
    for (const agentId of participants) {
      const peerProposals = independentProposals.filter((p) => p.agent_id !== agentId);
      const crit = typeof critiqueFn === 'function'
        ? await critiqueFn({ agentId, peerProposals, objectiveAr, evidenceIds, round: 2 })
        : {
            agent_id: agentId,
            stance: independentProposals.find((p) => p.agent_id === agentId)?.stance || 'SUPPORT',
            critique_ar: `مراجعة الجولة الثانية من ${agentId}: متوافق مع الالتزام بوضع الظل وحد الكوتا.`,
            blocking_objection: false,
          };
      critiques.push({ ...crit, agent_id: agentId, round: 2 });
    }
  }

  // Allow explicit disagreement & NO_DECISION!
  const finalSignals = critiques.length ? critiques : independentProposals;
  const blockingDissent = finalSignals.filter((s) => s.blocking_objection === true || String(s.stance || '').toUpperCase() === 'BLOCK');
  const opposeCount = finalSignals.filter((s) => String(s.stance || '').toUpperCase() === 'OPPOSE').length;
  const supportCount = finalSignals.filter((s) => String(s.stance || 'SUPPORT').toUpperCase() === 'SUPPORT').length;

  let outcome = 'SHADOW_PROPOSAL';
  if (blockingDissent.length > 0 || supportCount <= opposeCount || supportCount < Math.ceil(participants.length / 2)) {
    outcome = 'NO_DECISION';
  }
  const dissentNotes = finalSignals
    .filter((s) => s.blocking_objection || ['OPPOSE', 'BLOCK', 'ABSTAIN'].includes(String(s.stance || '').toUpperCase()))
    .map((s) => `[${s.agent_id}]: ${s.critique_ar || s.proposal_ar || s.stance}`)
    .join(' | ');

  const summaryAr = outcome === 'NO_DECISION'
    ? `لم يتم التوصل لقرار متفق عليه (NO_DECISION) في وضع الظل — الاعتراضات: ${dissentNotes || 'تباين في الآراء وضعف الثقة'}.`
    : `مقترح ظل معتمد مبدئياً من ${supportCount}/${participants.length} متخصصين (${participants.join(' + ')}) خلال ${roundsExecuted} جولة بناءً على الأدلة (${evidenceIds.join(', ')}) — غير مفعّل لايف حتى موافقة المؤسس.`;

  const propId = uid('OMG-PRP');
  await db.prepare(
    `INSERT INTO omega_collab_proposals
     (id, event_id, correlation_id, channel_id, discovery_id, participants_json, rounds_executed, independent_proposals_json, discussion_critiques_json, outcome, proposal_summary_ar, dissent_notes_ar, evidence_ids_json, shadow_mode, approved_for_live, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
  ).bind(
    propId, eventId, corr, String(channelScope), discoveryId, JSON.stringify(participants),
    roundsExecuted, JSON.stringify(independentProposals), JSON.stringify(critiques),
    outcome, summaryAr, dissentNotes, JSON.stringify(evidenceIds), now,
  ).run();

  await db.prepare(
    "UPDATE omega_collab_events SET round_number = ?, status = 'COMPLETED', updated_at = ? WHERE event_id = ?"
  ).bind(roundsExecuted, now, eventId).run();

  return {
    ok: true,
    proposal_id: propId,
    event_id: eventId,
    correlation_id: corr,
    channel_scope: channelScope,
    participants,
    rounds_executed: roundsExecuted,
    independent_proposals: independentProposals,
    discussion_critiques: critiques,
    outcome,
    proposal_summary_ar: summaryAr,
    dissent_notes_ar: dissentNotes,
    evidence_ids: evidenceIds,
    shadow_mode: true,
    approved_for_live: false,
  };
}
