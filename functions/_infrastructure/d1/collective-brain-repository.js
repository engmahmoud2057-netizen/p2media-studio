/**
 * P2Media Clean Architecture — Institutional Knowledge & Semantic Retrieval D1 Repository
 * ========================================================================================
 */

import { cairoNow, detectCrossChannelContamination, uid } from "../../_creator-core.js";
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  publishOmegaEvent,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import {
  OMEGA_EMBEDDING_VERSION,
  VALID_SCOPE_SET,
  VALID_CLASS_SET,
  PROTECTED_VALIDATED_CLASSES,
  UNVERIFIED_GENERATED_CLASSES,
  CANONICAL_AGENT_IDS,
  containsCredentialPattern,
  detectPromptInjection,
  normalizeArabicForNgrams,
  buildCharNgramVector,
  cosineSim,
  bm25FallbackScore,
  sha256Short,
} from "../../_domain/knowledge/collective-brain-policies.js";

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
  if (kClass === 'VALIDATED_LESSON') return { ok: false, code: 'INDEPENDENT_LESSON_EVIDENCE_REQUIRED' };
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
       AND quarantined = 0 AND knowledge_class NOT IN ('INVALIDATED','VALIDATED_LESSON') AND source_deleted_at IS NULL`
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
     WHERE quarantined = 0 AND knowledge_class NOT IN ('INVALIDATED','VALIDATED_LESSON') AND source_deleted_at IS NULL`
  ).all().catch(() => ({ results: [] }))).results || [];

  // Strict cross-channel & scope isolation filter
  const scoped = rows.filter((r) => {
    if (r.knowledge_class === 'VALIDATED_LESSON') return false;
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

  const trimmedQuery = String(queryAr || '').trim();
  const safeTopK = Math.max(1, Math.min(12, topK));
  if (!trimmedQuery) {
    // Inspection / browse mode (empty queryAr): return scoped non-quarantined knowledge ordered by recency
    // instead of computing cosineSim({}, vec) === 0 < minScore and falsely returning empty [].
    const ordered = [...scoped].sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
    return ordered.slice(0, safeTopK).map((r) => ({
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
      retriever_used: 'scoped_recency_browse',
      score: 1,
    }));
  }

  const qVec = buildCharNgramVector(trimmedQuery);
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
      score = bm25FallbackScore(trimmedQuery, `${r.title_ar} ${r.content_ar}`);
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
  return scored.slice(0, safeTopK);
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
// 4. Meta-Controller (Method metadata, not an assignment or a provider reservation)
// ---------------------------------------------------------------------------
