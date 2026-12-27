/**
 * P2Media R003 Stage 5 — Scoped Context Compiler, Cache Policy & Replay Metrics (Pure Domain)
 * ============================================================================================
 * Pure zero-I/O domain module (DIP compliant: zero D1, HTTP, SDK, or UI adapter imports).
 * Covers R003 §4.5, C11, C12, C13, C14, G11 (exposure manifest), and G12 (honest cost/quality replay).
 */

export const R003_CONTEXT_COMPILER_VERSION = '2026.12.27-r003-stage5-v1';

const SECRET_RE = /(?:sk-or-v1-[A-Za-z0-9_-]{12,}|AIzaSy[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{24,})/i;

export function tokenizeArabicAndLatin(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/[^\u0600-\u06FFa-z0-9\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function scoreRelevance(queryTokens, candidateText, importance = 5) {
  if (!queryTokens.length) return Number(importance || 5);
  const candTokens = new Set(tokenizeArabicAndLatin(candidateText));
  let hits = 0;
  for (const qt of queryTokens) {
    if (candTokens.has(qt)) hits += 1;
  }
  const lexicalScore = (hits / queryTokens.length) * 10;
  return Number((lexicalScore + Number(importance || 5) * 0.4).toFixed(4));
}

/**
 * Compiles a scoped, deduplicated, priority-budgeted prompt context with explicit delivered manifest.
 * - Mandatory policy & task sections ALWAYS survive.
 * - Foreign/unscoped or credential-bearing candidates are quarantined (NEVER included).
 * - Optional memory items are ranked by relevance + importance (no fixed 2-4 prefix starvation).
 */
export function compileScopedPromptContext({
  tenantId,
  businessId,
  queryText = '',
  mandatorySections = [],
  memoryCandidates = [],
  maxChars = 12000,
} = {}) {
  const cleanTenant = String(tenantId || '').trim();
  const cleanBiz = String(businessId || '').trim();
  if (!cleanTenant || !cleanBiz) {
    return { ok: false, code: 'CONTEXT_SCOPE_REQUIRED' };
  }

  const queryTokens = tokenizeArabicAndLatin(queryText);
  const quarantined = [];
  const eligibleMemories = [];
  const seenHashes = new Set();

  for (const m of (memoryCandidates || [])) {
    if (!m || typeof m !== 'object') continue;
    const rawBody = String(m.summary_text || m.original_content || m.lesson_ar || '').trim();
    if (!rawBody) continue;
    if (SECRET_RE.test(rawBody)) {
      quarantined.push({ memory_id: m.memory_id || m.id || null, reason: 'CREDENTIAL_DETECTED' });
      continue;
    }
    const mTenant = String(m.tenant_id || '').trim();
    const mBiz = String(m.business_id || m.channel_id || '').trim();
    if (!mTenant || !mBiz || mTenant !== cleanTenant || mBiz !== cleanBiz) {
      quarantined.push({ memory_id: m.memory_id || m.id || null, reason: `FOREIGN_OR_UNSCOPED:${mTenant || 'missing'}/${mBiz || 'missing'}` });
      continue;
    }
    const dedupKey = String(m.content_hash || rawBody);
    if (seenHashes.has(dedupKey)) continue;
    seenHashes.add(dedupKey);
    eligibleMemories.push({
      memory_id: m.memory_id || m.id,
      version: Number(m.version || 1),
      title: String(m.title_full || m.title_ar || ''),
      text: rawBody,
      score: scoreRelevance(queryTokens, `${m.title_full || m.title_ar || ''} ${rawBody}`, m.importance),
    });
  }

  eligibleMemories.sort((a, b) => b.score - a.score);

  const mandatoryPayload = (mandatorySections || []).map((s) => ({
    id: s.id,
    version: s.version || 'v1',
    text: String(s.text || ''),
  }));

  const includedMemories = [];
  const omittedMemories = [];

  const renderJson = (mems) => JSON.stringify({
    compiler_version: R003_CONTEXT_COMPILER_VERSION,
    scope: [cleanTenant, cleanBiz],
    mandatory: mandatoryPayload,
    memories: mems.map((m) => ({ id: m.memory_id, version: m.version, title: m.title, text: m.text })),
  });

  for (const mem of eligibleMemories) {
    const nextList = [...includedMemories, mem];
    if (renderJson(nextList).length <= maxChars) {
      includedMemories.push(mem);
    } else {
      omittedMemories.push({ memory_id: mem.memory_id, version: mem.version, reason: 'BUDGET_EXCEEDED', score: mem.score });
    }
  }

  const compiledJson = renderJson(includedMemories);
  return {
    ok: true,
    scope: [cleanTenant, cleanBiz],
    compiled_json: compiledJson,
    chars: compiledJson.length,
    estimated_tokens: Math.ceil(compiledJson.length / 3.5),
    manifest: {
      retrieved_ids: eligibleMemories.map((m) => ({ id: m.memory_id, version: m.version })),
      included_ids: includedMemories.map((m) => ({ id: m.memory_id, version: m.version })),
      omitted: omittedMemories,
      quarantined,
      mandatory_ids: mandatoryPayload.map((s) => s.id),
    },
  };
}

/**
 * Validates immutable result cache reuse strictly under matching scope, task, input/policy/model
 * versions and permissions (R003 §4.5). Never leaks cross-tenant or stale-grant cache entries.
 */
export function evaluateScopedCacheReuse({
  cachedEntry,
  requestedScope,
  taskKey,
  inputHash,
  policyVersion,
  modelId,
  permissionsDigest,
} = {}) {
  if (!cachedEntry || typeof cachedEntry !== 'object') {
    return { hit: false, reason: 'CACHE_MISS' };
  }
  const scopeMatch = Array.isArray(requestedScope)
    && Array.isArray(cachedEntry.scope)
    && requestedScope.length === 2
    && cachedEntry.scope.length === 2
    && requestedScope[0] === cachedEntry.scope[0]
    && requestedScope[1] === cachedEntry.scope[1];
  if (!scopeMatch) return { hit: false, reason: 'CACHE_SCOPE_MISMATCH' };
  if (cachedEntry.task_key !== taskKey) return { hit: false, reason: 'CACHE_TASK_MISMATCH' };
  if (cachedEntry.input_hash !== inputHash) return { hit: false, reason: 'CACHE_INPUT_MISMATCH' };
  if (cachedEntry.policy_version !== policyVersion) return { hit: false, reason: 'CACHE_POLICY_VERSION_MISMATCH' };
  if (cachedEntry.model_id !== modelId) return { hit: false, reason: 'CACHE_MODEL_MISMATCH' };
  if (cachedEntry.permissions_digest !== permissionsDigest) return { hit: false, reason: 'CACHE_PERMISSIONS_CHANGED' };
  if (cachedEntry.validated !== true) return { hit: false, reason: 'CACHE_ENTRY_UNVALIDATED' };
  return { hit: true, reason: 'VERIFIED_IMMUTABLE_CACHE_HIT', payload: cachedEntry.payload };
}

function percentile(sortedNums, p) {
  if (!sortedNums.length) return null;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return sortedNums[idx];
}

function summarizeReplayGroup(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  let totalAttempts = 0;
  let acceptedArtifacts = 0;
  let falseRejections = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUsd = 0;
  let unknownUsageCount = 0;
  let estimatedUsageCount = 0;
  const latencies = [];
  const qualityScores = [];

  for (const r of list) {
    totalAttempts += Math.max(1, Number(r.attempts || 1));
    if (r.accepted === true) acceptedArtifacts += 1;
    if (r.false_rejection === true) falseRejections += 1;
    if (Number.isFinite(r.latency_ms)) latencies.push(Number(r.latency_ms));
    if (Number.isFinite(r.quality_score)) qualityScores.push(Number(r.quality_score));
    if (r.usage_status === 'UNKNOWN' || r.input_tokens == null || r.output_tokens == null) {
      unknownUsageCount += 1;
    } else {
      if (r.usage_status === 'ESTIMATED') estimatedUsageCount += 1;
      totalInputTokens += Number(r.input_tokens || 0);
      totalOutputTokens += Number(r.output_tokens || 0);
    }
    if (Number.isFinite(r.cost_usd)) totalCostUsd += Number(r.cost_usd);
  }
  latencies.sort((a, b) => a - b);
  const avgQuality = qualityScores.length
    ? Number((qualityScores.reduce((s, v) => s + v, 0) / qualityScores.length).toFixed(2))
    : null;

  return {
    logical_units: list.length,
    total_attempts: totalAttempts,
    accepted_artifacts: acceptedArtifacts,
    completion_rate: list.length ? Number((acceptedArtifacts / list.length).toFixed(4)) : null,
    false_rejection_rate: list.length ? Number((falseRejections / list.length).toFixed(4)) : null,
    total_input_tokens: totalInputTokens,
    total_output_tokens: totalOutputTokens,
    tokens_per_accepted_artifact: acceptedArtifacts > 0
      ? Math.round((totalInputTokens + totalOutputTokens) / acceptedArtifacts)
      : null,
    p50_latency_ms: percentile(latencies, 50),
    p95_latency_ms: percentile(latencies, 95),
    total_cost_usd: Number(totalCostUsd.toFixed(6)),
    cost_per_accepted_usd: acceptedArtifacts > 0
      ? Number((totalCostUsd / acceptedArtifacts).toFixed(6))
      : null,
    avg_quality_score: avgQuality,
    unknown_usage_count: unknownUsageCount,
    estimated_usage_count: estimatedUsageCount,
  };
}

/**
 * Compares representative historical replay before vs after on identical inputs/config/rubric (G12).
 * Includes ALL failed attempts in the numerator and flags quality regressions honestly.
 */
export function computeReplayEfficiencyComparison(beforeRuns = [], afterRuns = [], { maxQualityDrop = 0.25 } = {}) {
  const before = summarizeReplayGroup(beforeRuns);
  const after = summarizeReplayGroup(afterRuns);
  const qualityDelta = (before.avg_quality_score !== null && after.avg_quality_score !== null)
    ? Number((after.avg_quality_score - before.avg_quality_score).toFixed(2))
    : null;
  const qualityMaintained = qualityDelta === null ? null : qualityDelta >= -Math.abs(maxQualityDrop);
  const tokenDeltaPerAccepted = (before.tokens_per_accepted_artifact !== null && after.tokens_per_accepted_artifact !== null)
    ? after.tokens_per_accepted_artifact - before.tokens_per_accepted_artifact
    : null;

  return {
    before,
    after,
    delta: {
      tokens_per_accepted_artifact: tokenDeltaPerAccepted,
      cost_per_accepted_usd: (before.cost_per_accepted_usd !== null && after.cost_per_accepted_usd !== null)
        ? Number((after.cost_per_accepted_usd - before.cost_per_accepted_usd).toFixed(6))
        : null,
      quality_score_delta: qualityDelta,
      quality_maintained: qualityMaintained,
    },
    accepted_for_release: qualityMaintained === true && (after.accepted_artifacts >= before.accepted_artifacts),
  };
}
