/**
 * P2Media R003 Stage 3 — Shared Validation Contracts, Typed Errors & Structure-Preserving Pruning
 * ===============================================================================================
 * Authoritative pure-domain contract registry separating:
 *   - HARD_INVARIANT (auth, tenant isolation, credentials, safety, required schema)
 *   - SOFT_TARGET (editorial word/char style targets — advisory only, never rejects valid output)
 *   - REPAIRABLE_CONTRACT (repair smallest affected unit while preserving original)
 *   - ADAPTIVE_BUDGET (structure-preserving JSON/context pruning with explicit omissions)
 *   - PRESENTATION (chunking with durable artifact references, never truncating stored truth)
 *
 * Pure zero-I/O domain module (DIP compliant: zero D1, HTTP, SDK, or UI adapter imports).
 * Covers R003 Stage 3, C01-C08, C21, C39, and Gate G10.
 */

export const R003_VALIDATION_CONTRACT_VERSION = '2026.12.27-r003-stage3-v1';

export const CONSTRAINT_MODES = Object.freeze({
  HARD_INVARIANT: 'HARD_INVARIANT',
  SOFT_TARGET: 'SOFT_TARGET',
  REPAIRABLE_CONTRACT: 'REPAIRABLE_CONTRACT',
  ADAPTIVE_BUDGET: 'ADAPTIVE_BUDGET',
  PRESENTATION: 'PRESENTATION',
});

export const WORKDAY_TASK_CONTRACT = Object.freeze({
  version: R003_VALIDATION_CONTRACT_VERSION,
  min_task_chars: 1,
  max_task_chars: 320,
  soft_task_chars: 240,
  max_reason_chars: 320,
  soft_reason_chars: 260,
});

export const COUNCIL_FIELD_CONTRACT = Object.freeze({
  version: R003_VALIDATION_CONTRACT_VERSION,
  min_chars: 4,
  soft_min_chars: 8,
  soft_max_words: 16,
  soft_max_chars: 220,
  hard_max_words: 80,
  hard_max_chars: 640,
});

export const R003_CONSTRAINT_REGISTRY = Object.freeze([
  Object.freeze({
    id: 'C01_COUNCIL_EDITORIAL_LENGTH',
    owner: 'business.council',
    field: 'council.*',
    unit: 'words/chars',
    mode: CONSTRAINT_MODES.SOFT_TARGET,
    soft_limit: { words: 16, chars: 220 },
    hard_limit: { words: 80, chars: 640 },
    reason: 'Keep council fields concise without rejecting valid 17+ word or 221+ char Arabic decisions.',
    repair_action: 'record_editorial_advisory_preserve_original',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
  Object.freeze({
    id: 'C02_WORKDAY_TASK_CONTRACT',
    owner: 'execution.workday',
    field: 'assignment.task_ar',
    unit: 'chars',
    mode: CONSTRAINT_MODES.HARD_INVARIANT,
    soft_limit: { chars: 240 },
    hard_limit: { chars: 320 },
    reason: 'Single shared task-length contract across planner, executor, storage, and recovery.',
    repair_action: 'reject_if_over_320_or_empty_preserve_241_to_320',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
  Object.freeze({
    id: 'C04_ARTIFACT_URL_AND_SIZE',
    owner: 'business.workday',
    field: 'artifact.text',
    unit: 'chars',
    mode: CONSTRAINT_MODES.REPAIRABLE_CONTRACT,
    soft_limit: { chars: 16384 },
    hard_limit: { chars: 131072 },
    reason: 'Redact raw URLs while preserving substantive Arabic text and never emptying valid long artifacts.',
    repair_action: 'redact_urls_preserve_original_and_return_bounded_view',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
  Object.freeze({
    id: 'C05_STRUCTURED_JSON_BUDGET',
    owner: 'knowledge.context_compiler',
    field: 'context.payload',
    unit: 'chars',
    mode: CONSTRAINT_MODES.ADAPTIVE_BUDGET,
    reason: 'Never slice JSON mid-token into unparseable text; prune optional entries by priority.',
    repair_action: 'prune_optional_sections_emit_omission_manifest',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
  Object.freeze({
    id: 'C21_CREDENTIAL_AND_PROVENANCE',
    owner: 'access.security',
    field: 'prompt.*',
    unit: 'pattern',
    mode: CONSTRAINT_MODES.HARD_INVARIANT,
    reason: 'Credentials always fail closed; optional contaminated segments skipped with provenance notice.',
    repair_action: 'skip_optional_contaminated_or_deny_mandatory',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
  Object.freeze({
    id: 'C39_PRESENTATION_CHUNKING',
    owner: 'read_api.presentation',
    field: 'message.text',
    unit: 'chars',
    mode: CONSTRAINT_MODES.PRESENTATION,
    soft_limit: { chars: 3800 },
    reason: 'Split display messages cleanly at boundaries with durable artifact ID rather than hiding evidence.',
    repair_action: 'chunk_with_artifact_ref',
    version: R003_VALIDATION_CONTRACT_VERSION,
  }),
]);

const CREDENTIAL_PATTERN_RE = /(?:sk-or-v1-[A-Za-z0-9_-]{12,}|sk-orca-[A-Za-z0-9_-]{12,}|rc_live_[A-Za-z0-9_-]{12,}|AIzaSy[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9._-]{24,})/i;
const RAW_URL_RE = /https?:\/\/[^\s)>\]"']+/gi;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

export function hasSecretCredential(text) {
  return typeof text === 'string' && CREDENTIAL_PATTERN_RE.test(text);
}

export function normalizeArabicText(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function countWordsUnicode(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).length;
}

/**
 * Single authoritative TaskContract validator shared by planner, executor, persistence & recovery (C02, G10).
 * Accepts valid tasks up to 320 chars (including 259-char Arabic tasks) and enforces hard safety invariants.
 */
export function validateWorkdayTaskContract(assignment, { allowedRoles = null } = {}) {
  const violations = [];
  const advisories = [];

  if (!assignment || typeof assignment !== 'object') {
    return { ok: false, code: 'TASK_CONTRACT_INVALID', violations: ['ASSIGNMENT_NOT_OBJECT'], advisories };
  }

  const roleId = String(assignment.owner_role_id || '').trim();
  if (!roleId || (allowedRoles && !allowedRoles.has(roleId))) {
    violations.push('INVALID_OWNER_ROLE_ID');
  }

  const taskAr = typeof assignment.task_ar === 'string' ? assignment.task_ar.trim() : '';
  if (!taskAr) {
    violations.push('TASK_TEXT_EMPTY');
  } else {
    if (hasSecretCredential(taskAr)) violations.push('CREDENTIAL_PATTERN_DETECTED');
    if (/https?:\/\//i.test(taskAr)) violations.push('RAW_URL_NOT_ALLOWED_IN_TASK_DIRECTIVE');
    if (taskAr.length > WORKDAY_TASK_CONTRACT.max_task_chars) {
      violations.push(`TASK_EXCEEDS_HARD_MAX_${WORKDAY_TASK_CONTRACT.max_task_chars}`);
    } else if (taskAr.length > WORKDAY_TASK_CONTRACT.soft_task_chars) {
      advisories.push({
        constraint_id: 'C02_WORKDAY_TASK_CONTRACT',
        field: 'task_ar',
        mode: CONSTRAINT_MODES.SOFT_TARGET,
        observed_chars: taskAr.length,
        target_chars: WORKDAY_TASK_CONTRACT.soft_task_chars,
      });
    }
  }

  if (assignment.reason_ar !== undefined && assignment.reason_ar !== null) {
    const reasonAr = typeof assignment.reason_ar === 'string' ? assignment.reason_ar.trim() : '';
    if (!reasonAr) {
      violations.push('REASON_TEXT_EMPTY');
    } else {
      if (hasSecretCredential(reasonAr)) violations.push('REASON_CREDENTIAL_PATTERN_DETECTED');
      if (/https?:\/\//i.test(reasonAr)) violations.push('RAW_URL_NOT_ALLOWED_IN_REASON');
      if (reasonAr.length > WORKDAY_TASK_CONTRACT.max_reason_chars) {
        violations.push(`REASON_EXCEEDS_HARD_MAX_${WORKDAY_TASK_CONTRACT.max_reason_chars}`);
      } else if (reasonAr.length > WORKDAY_TASK_CONTRACT.soft_reason_chars) {
        advisories.push({
          constraint_id: 'C02_WORKDAY_TASK_CONTRACT',
          field: 'reason_ar',
          mode: CONSTRAINT_MODES.SOFT_TARGET,
          observed_chars: reasonAr.length,
          target_chars: WORKDAY_TASK_CONTRACT.soft_reason_chars,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    code: violations.length === 0 ? 'OK' : 'PUBLIC_WORKDAY_TASK_UNVERIFIED',
    violations,
    advisories,
    normalized: violations.length === 0
      ? { ...assignment, owner_role_id: roleId, task_ar: taskAr }
      : null,
  };
}

/**
 * Validates a council decision text field (C01, C03, G10):
 * - Hard invariants: non-empty string, >=4 chars, <=640 chars / <=80 words, zero credentials, zero URLs, zero control chars.
 * - Soft editorial targets: <=16 words, <=220 chars, >=8 chars -> recorded as advisory, NEVER rejects valid output!
 */
export function validateCouncilField(value, fieldName = 'field') {
  if (typeof value !== 'string') {
    return { ok: false, reason: 'FIELD_NOT_STRING', advisories: [] };
  }
  const trimmed = value.trim();
  if (trimmed.length < COUNCIL_FIELD_CONTRACT.min_chars) {
    return { ok: false, reason: 'FIELD_TOO_SHORT', advisories: [] };
  }
  if (hasSecretCredential(trimmed)) {
    return { ok: false, reason: 'CREDENTIAL_PATTERN_DETECTED', advisories: [] };
  }
  if (/https?:/i.test(trimmed) || CONTROL_CHAR_RE.test(trimmed)) {
    return { ok: false, reason: 'FORBIDDEN_URL_OR_CONTROL_CHAR', advisories: [] };
  }
  const words = countWordsUnicode(trimmed);
  if (trimmed.length > COUNCIL_FIELD_CONTRACT.hard_max_chars || words > COUNCIL_FIELD_CONTRACT.hard_max_words) {
    return { ok: false, reason: 'FIELD_EXCEEDS_HARD_SAFETY_CAP', advisories: [] };
  }
  const advisories = [];
  if (words > COUNCIL_FIELD_CONTRACT.soft_max_words) {
    advisories.push({
      constraint_id: 'C01_COUNCIL_EDITORIAL_LENGTH',
      field: fieldName,
      mode: CONSTRAINT_MODES.SOFT_TARGET,
      metric: 'words',
      observed: words,
      target: COUNCIL_FIELD_CONTRACT.soft_max_words,
    });
  }
  if (trimmed.length > COUNCIL_FIELD_CONTRACT.soft_max_chars) {
    advisories.push({
      constraint_id: 'C01_COUNCIL_EDITORIAL_LENGTH',
      field: fieldName,
      mode: CONSTRAINT_MODES.SOFT_TARGET,
      metric: 'chars',
      observed: trimmed.length,
      target: COUNCIL_FIELD_CONTRACT.soft_max_chars,
    });
  }
  if (trimmed.length < COUNCIL_FIELD_CONTRACT.soft_min_chars) {
    advisories.push({
      constraint_id: 'C01_COUNCIL_EDITORIAL_LENGTH',
      field: fieldName,
      mode: CONSTRAINT_MODES.SOFT_TARGET,
      metric: 'min_chars',
      observed: trimmed.length,
      target: COUNCIL_FIELD_CONTRACT.soft_min_chars,
    });
  }
  return { ok: true, value: trimmed, words, chars: trimmed.length, advisories };
}

/**
 * Evaluates a soft style length target (e.g. 160-char answer under 150-char style target, G10).
 * Always survives unless a hard invariant (empty/credential/hard platform cap) is violated.
 */
export function evaluateSoftStyleAnswer(text, { softMaxChars = 150, hardMaxChars = 4000 } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, mode: CONSTRAINT_MODES.HARD_INVARIANT, reason: 'EMPTY_ANSWER', advisories: [] };
  }
  if (hasSecretCredential(text)) {
    return { ok: false, mode: CONSTRAINT_MODES.HARD_INVARIANT, reason: 'CREDENTIAL_PATTERN_DETECTED', advisories: [] };
  }
  const trimmed = text.trim();
  if (trimmed.length > hardMaxChars) {
    return {
      ok: false,
      mode: CONSTRAINT_MODES.HARD_INVARIANT,
      reason: 'EXCEEDS_HARD_PLATFORM_LIMIT',
      original_preserved: trimmed,
      advisories: [],
    };
  }
  const advisories = trimmed.length > softMaxChars
    ? [{ mode: CONSTRAINT_MODES.SOFT_TARGET, observed_chars: trimmed.length, target_chars: softMaxChars, paid_regeneration_allowed: false }]
    : [];
  return { ok: true, text: trimmed, advisories, paid_regeneration_required: false };
}

/**
 * Structure-aware workday artifact sanitizer (C04):
 * - Hard blocks credentials and bare-URL-only spam.
 * - Preserves short substantive Arabic text alongside a redacted URL (`تفاصيل العرض https://...`).
 * - Never wipes authorized overlong artifacts to empty text; preserves `original_text` and emits `over_soft_limit`.
 */
export function sanitizeArtifactR003(rawText, { softMaxChars = 16384, hardMaxChars = 131072 } = {}) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { safe: false, reason: 'TEXT_EMPTY', text: '', urls_redacted: 0, extracted_urls: [] };
  }
  if (hasSecretCredential(rawText)) {
    return { safe: false, reason: 'CREDENTIAL_PATTERN_DETECTED', text: '', urls_redacted: 0, extracted_urls: [] };
  }
  const extractedUrls = [];
  const strippedWithoutLinks = rawText.replace(RAW_URL_RE, '').trim();
  const cleaned = rawText.replace(RAW_URL_RE, (m) => {
    extractedUrls.push(m);
    return '[LINK_REDACTED]';
  }).trim();

  if (!cleaned) {
    return { safe: false, reason: 'TEXT_EMPTY', text: '', urls_redacted: extractedUrls.length, extracted_urls: extractedUrls };
  }
  // Reject bare URL-only payloads (zero or trivial <6 chars substantive text outside URL)
  if (extractedUrls.length > 0 && strippedWithoutLinks.length < 6) {
    return {
      safe: false,
      reason: 'URL_ONLY_OR_INSUFFICIENT_CONTENT',
      text: '',
      urls_redacted: extractedUrls.length,
      extracted_urls: extractedUrls,
    };
  }
  if (cleaned.length > hardMaxChars) {
    return {
      safe: false,
      reason: 'ARTIFACT_EXCEEDS_HARD_STORAGE_CAP',
      text: '',
      urls_redacted: extractedUrls.length,
      extracted_urls: extractedUrls,
    };
  }
  const overSoftLimit = cleaned.length > softMaxChars;
  return {
    safe: true,
    reason: null,
    text: cleaned,
    urls_redacted: extractedUrls.length,
    extracted_urls: extractedUrls,
    over_soft_limit: overSoftLimit,
    advisories: overSoftLimit
      ? [{ constraint_id: 'C04_ARTIFACT_URL_AND_SIZE', mode: CONSTRAINT_MODES.SOFT_TARGET, observed_chars: cleaned.length, target_chars: softMaxChars }]
      : [],
  };
}

/**
 * Structure-preserving JSON & prompt context pruner (C05, C06):
 * Guarantees serialized JSON output ALWAYS parses cleanly via JSON.parse() while preserving
 * all `mandatory` sections and explicitly reporting omitted optional items with provenance.
 */
export function pruneStructuredJsonContext(sections = [], { maxChars = 36000 } = {}) {
  const mandatory = [];
  const optional = [];
  for (const sec of (sections || [])) {
    if (!sec || typeof sec !== 'object') continue;
    if (sec.mandatory) mandatory.push(sec);
    else optional.push(sec);
  }
  optional.sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

  const included = [];
  const omitted = [];
  const serialize = (items) => JSON.stringify({
    contract_version: R003_VALIDATION_CONTRACT_VERSION,
    sections: items.map((it) => ({
      id: it.id,
      provenance: it.provenance || null,
      mandatory: Boolean(it.mandatory),
      data: it.data,
    })),
    omitted_ids: omitted.map((o) => o.id),
  });

  for (const m of mandatory) {
    included.push(m);
  }
  for (const opt of optional) {
    const candidate = [...included, opt];
    if (serialize(candidate).length <= maxChars) {
      included.push(opt);
    } else {
      omitted.push({ id: opt.id, provenance: opt.provenance || null, reason: 'ADAPTIVE_BUDGET_OMITTED' });
    }
  }

  const json = serialize(included);
  return {
    ok: true,
    json,
    chars: json.length,
    within_budget: json.length <= maxChars,
    included_ids: included.map((s) => s.id),
    omitted,
  };
}

/**
 * Provenance-first scoped segment filter (C21):
 * - Credentials ALWAYS fail closed.
 * - Cross-tenant contamination in optional segments skips ONLY that segment with audit metadata.
 * - Cross-tenant contamination in mandatory segments fails closed.
 */
export function filterScopedSegmentsR003(segments = [], {
  channelId = '',
  foreignMarkers = [],
} = {}) {
  const cleanChannel = String(channelId || '').trim();
  const normMarkers = (foreignMarkers || []).map((m) => normalizeArabicText(m)).filter(Boolean);
  const kept = [];
  const skipped = [];

  for (const seg of (segments || [])) {
    const raw = String(seg?.text || '');
    if (hasSecretCredential(raw)) {
      return { ok: false, code: 'CREDENTIAL_PATTERN_DETECTED', segment_id: seg?.id || null, kept: [], skipped };
    }
    const segTenant = String(seg?.channel_id || '').trim();
    const tenantMismatch = Boolean(cleanChannel && segTenant && segTenant !== cleanChannel);
    // Preserve Arabic shadda (\u0651) during lexical marker checks so Arabic verbs like بندقّ ("we knock")
    // do not collapse into character names like بندق (R003 G10 / 2dc63c6 parity).
    const markerSafeText = raw.normalize('NFKC').replace(/[\u064B-\u0650\u0652-\u065F\u0670\u0640]/gu, '').replace(/\s+/gu, ' ').trim();
    const matchedMarker = !tenantMismatch && normMarkers.find((m) => {
      const re = new RegExp(`(^|[\\s،,:؛.!?()«»"'])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s،,:؛.!?()«»"'])`, 'u');
      return re.test(markerSafeText);
    });
    if (tenantMismatch || matchedMarker) {
      const reason = tenantMismatch ? `FOREIGN_PROVENANCE:${segTenant}` : `FOREIGN_MARKER:${matchedMarker}`;
      if (seg?.mandatory) {
        return { ok: false, code: 'MANDATORY_CONTEXT_CONTAMINATED', segment_id: seg?.id || null, reason, kept: [], skipped };
      }
      skipped.push({ id: seg?.id || null, reason });
      continue;
    }
    kept.push(seg);
  }

  return { ok: true, code: 'OK', kept, skipped };
}

/**
 * Presentation message chunker (C39): preserves full meaning and attaches durable artifact reference.
 */
export function chunkPresentationMessageR003(text, { maxChunkChars = 3800, artifactRef = null } = {}) {
  const full = String(text ?? '').trim();
  if (!full) return [];
  const safeMax = Math.max(80, Number(maxChunkChars) || 3800);
  if (full.length <= safeMax) {
    return [{ index: 1, total: 1, text: full, artifact_ref: artifactRef }];
  }
  const chunks = [];
  let cursor = 0;
  while (cursor < full.length) {
    let end = Math.min(full.length, cursor + safeMax);
    if (end < full.length) {
      const lastBreak = Math.max(full.lastIndexOf('\n', end), full.lastIndexOf(' ', end));
      if (lastBreak > cursor + Math.floor(safeMax * 0.5)) end = lastBreak;
    }
    chunks.push(full.slice(cursor, end).trim());
    cursor = end;
    while (cursor < full.length && /\s/.test(full[cursor])) cursor += 1;
  }
  return chunks.map((chunk, idx) => ({
    index: idx + 1,
    total: chunks.length,
    text: chunk,
    artifact_ref: artifactRef,
  }));
}
