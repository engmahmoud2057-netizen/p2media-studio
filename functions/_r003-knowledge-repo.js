/**
 * P2Media R003 Stage 5 — Versioned Knowledge & Verified Learning Evidence Repository
 * ==================================================================================
 * Storage adapter over additive migration 0028 (`r003_memory_versions`, `r003_memory_application_events`).
 * Enforces:
 *   - C09: Preserves full authorized original + versioned summary; SHA-256 title_hash prevents prefix collisions;
 *     never claims success on D1 write failure; blocks raw credentials.
 *   - G11: Distinguishes RETRIEVED / EXPOSED / CITED / VERIFIED_APPLIED; citation-only or rejected drafts
 *     NEVER increment verified_applied_count; retries on the same decision + memory version increment ONCE;
 *     legacy counters remain explicitly labeled legacy_unverified.
 */

const CREDENTIAL_RE = /(?:sk-or-v1-[A-Za-z0-9_-]{12,}|AIzaSy[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{24,})/i;
const VALID_EVENT_TYPES = new Set(['RETRIEVED', 'EXPOSED', 'CITED', 'VERIFIED_APPLIED']);

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text ?? '')));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function assertScope(tenantId, businessId) {
  const t = String(tenantId || '').trim();
  const b = String(businessId || '').trim();
  if (!t || !b) throw new Error('R003_KNOWLEDGE_REPO_REQUIRES_TENANT_AND_BUSINESS');
  return { t, b };
}

/**
 * Stores a versioned memory preserving full original content and preventing same-prefix collisions (C09).
 */
export async function storeVersionedMemory(db, {
  tenantId,
  businessId,
  authorAgentId = 'AGT-01',
  memoryType = 'directing_lesson',
  titleFull,
  originalContent,
  summaryText = '',
  importance = 7,
  sourceRef = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const fullTitle = String(titleFull || '').trim();
  const fullBody = String(originalContent || '').trim();
  if (!fullTitle || !fullBody) return { ok: false, code: 'MEMORY_TITLE_AND_CONTENT_REQUIRED' };
  if (CREDENTIAL_RE.test(fullTitle) || CREDENTIAL_RE.test(fullBody)) {
    return { ok: false, code: 'CREDENTIAL_PATTERN_BLOCKED' };
  }
  const titleHash = await sha256Hex(fullTitle.normalize('NFKC'));
  const contentHash = await sha256Hex(fullBody.normalize('NFKC'));
  const cleanSummary = String(summaryText || '').trim() || (fullBody.length <= 280 ? fullBody : `${fullBody.slice(0, 277).trim()}...`);
  const imp = Math.max(1, Math.min(10, Number(importance) || 7));

  try {
    const existing = await db.prepare(`
      SELECT memory_id, MAX(version) AS max_ver
        FROM r003_memory_versions
       WHERE tenant_id = ? AND business_id = ? AND title_hash = ?
       GROUP BY memory_id
       LIMIT 1
    `).bind(t, b, titleHash).first();

    const memoryId = existing?.memory_id || `RMEM-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const nextVersion = existing?.max_ver ? Number(existing.max_ver) + 1 : 1;

    const ins = await db.prepare(`
      INSERT INTO r003_memory_versions
        (memory_id, version, tenant_id, business_id, author_agent_id, memory_type,
         title_full, title_hash, original_content, summary_text, content_hash,
         importance, source_ref, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      memoryId, nextVersion, t, b, String(authorAgentId), String(memoryType),
      fullTitle, titleHash, fullBody, cleanSummary, contentHash,
      imp, sourceRef, nowIso,
    ).run();

    if (!ins?.success || Number(ins?.meta?.changes) !== 1) {
      return { ok: false, code: 'MEMORY_WRITE_FAILED' };
    }
    return {
      ok: true,
      memory_id: memoryId,
      version: nextVersion,
      title_hash: titleHash,
      content_hash: contentHash,
      original_length: fullBody.length,
    };
  } catch (err) {
    return { ok: false, code: 'MEMORY_WRITE_FAILED', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Records an idempotent scoped memory evidence event (G11):
 * - VERIFIED_APPLIED requires `artifactAccepted === true`, non-empty `artifactId`, AND an existing
 *   matching `(memory_id, version)` inside the same `(tenant_id, business_id)`.
 * - Replays on the same `(tenant_id, business_id, decision_id, memory_id, memory_version, event_type)`
 *   deduplicate cleanly so verified_applied_count increments AT MOST ONCE across retries.
 */
export async function recordMemoryEvidenceEvent(db, {
  tenantId,
  businessId,
  memoryId,
  memoryVersion,
  decisionId,
  artifactId = null,
  artifactAccepted = false,
  eventType,
  provenance = {},
  nowIso = new Date().toISOString(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const type = String(eventType || '').trim().toUpperCase();
  if (!VALID_EVENT_TYPES.has(type)) {
    return { ok: false, code: 'INVALID_MEMORY_EVENT_TYPE' };
  }
  const decId = String(decisionId || '').trim();
  const memId = String(memoryId || '').trim();
  const ver = Number(memoryVersion);
  if (!decId || !memId || !Number.isInteger(ver) || ver < 1) {
    return { ok: false, code: 'MEMORY_EVENT_IDENTITY_REQUIRED' };
  }
  if (type === 'VERIFIED_APPLIED') {
    if (artifactAccepted !== true || !String(artifactId || '').trim()) {
      return { ok: false, code: 'VERIFIED_APPLIED_REQUIRES_ACCEPTED_ARTIFACT' };
    }
  }

  try {
    // Verify the cited memory version genuinely exists in the SAME tenant/business scope
    const memRow = await db.prepare(
      'SELECT memory_id FROM r003_memory_versions WHERE tenant_id = ? AND business_id = ? AND memory_id = ? AND version = ? LIMIT 1',
    ).bind(t, b, memId, ver).first();
    if (!memRow) {
      return { ok: false, code: 'MEMORY_VERSION_NOT_FOUND_IN_SCOPE' };
    }

    const eventId = `RMEVT-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const res = await db.prepare(`
      INSERT OR IGNORE INTO r003_memory_application_events
        (event_id, tenant_id, business_id, memory_id, memory_version, decision_id,
         artifact_id, artifact_accepted, event_type, provenance_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      eventId, t, b, memId, ver, decId,
      artifactId ? String(artifactId) : null,
      artifactAccepted ? 1 : 0,
      type,
      JSON.stringify(provenance || {}),
      nowIso,
    ).run();

    const inserted = res?.success === true && Number(res?.meta?.changes) === 1;
    return {
      ok: true,
      inserted,
      deduplicated: !inserted,
      event_type: type,
      memory_id: memId,
      memory_version: ver,
    };
  } catch (err) {
    return { ok: false, code: 'MEMORY_EVENT_WRITE_FAILED', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Computes derived evidence counts separately for retrieved, exposed, cited, and verified_applied,
 * keeping any legacy counter explicitly labeled as `legacy_unverified` (G11).
 */
export async function getDerivedMemoryEvidenceCounts(db, {
  tenantId,
  businessId,
  memoryId,
  legacyTimesApplied = null,
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const rows = (await db.prepare(`
    SELECT event_type, COUNT(*) AS cnt
      FROM r003_memory_application_events
     WHERE tenant_id = ? AND business_id = ? AND memory_id = ?
     GROUP BY event_type
  `).bind(t, b, String(memoryId)).all()).results || [];

  const counts = Object.fromEntries(rows.map((r) => [r.event_type, Number(r.cnt || 0)]));
  return {
    scope: [t, b],
    memory_id: String(memoryId),
    retrieved_count: counts.RETRIEVED || 0,
    exposed_count: counts.EXPOSED || 0,
    cited_count: counts.CITED || 0,
    verified_applied_count: counts.VERIFIED_APPLIED || 0,
    legacy_unverified_count: legacyTimesApplied !== null ? Number(legacyTimesApplied) : null,
    legacy_counter_label: legacyTimesApplied !== null ? 'legacy_unverified' : null,
  };
}
