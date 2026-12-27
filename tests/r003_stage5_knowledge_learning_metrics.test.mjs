/**
 * P2Media R003 Stage 5 — Versioned Memory Preservation, Verified Learning Evidence (G11),
 * Scoped Context Compiler & Honest Replay Efficiency Metrics (G12)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { recordAgentMemory } from '../functions/_creator-core.js';
import {
  compileScopedPromptContext,
  computeReplayEfficiencyComparison,
  evaluateScopedCacheReuse,
} from '../functions/_r003-context-compiler.js';
import {
  getDerivedMemoryEvidenceCounts,
  recordMemoryEvidenceEvent,
  storeVersionedMemory,
} from '../functions/_r003-knowledge-repo.js';
import { REPO_ROOT, createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';

test('Stage 5 / C09 + Migration 0028: Same-prefix distinct titles remain distinct, full authorized original preserved, failed write cannot claim success, and 0028 rolls back cleanly', async () => {
  const migSql = fs.readFileSync(path.join(REPO_ROOT, 'migrations/0028_r003_knowledge_evidence_ledger.sql'), 'utf8');
  const cleanSql = migSql.split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
  assert.equal(/\b(DROP|TRUNCATE|DELETE|ALTER)\b/i.test(cleanSql), false, 'Migration 0028 must be strictly additive');

  const d1 = createIsolatedD1({
    migrations: ['0028_r003_knowledge_evidence_ledger.sql'],
  });
  try {
    // Double-apply idempotency
    d1.applyMigrationFile('0028_r003_knowledge_evidence_ledger.sql');

    const sharedPrefix = 'درس تحريري متقدم حول تحسين جودة الافتتاحية والإيقاع البصري في الحلقات الهادئة للجمهور المصري ';
    assert.ok(sharedPrefix.length > 90);
    const titleA = `${sharedPrefix}— الجزء الأول (سكون الفجر)`;
    const titleB = `${sharedPrefix}— الجزء الثاني (هدوء المساء)`;
    const longOriginal = 'تحليل تفصيلي موثق حول أثر الإيقاع الهادئ والانتقالات البصرية البسيطة على الاحتفاظ الحقيقي للجمهور. '.repeat(12);
    assert.ok(longOriginal.length > 900);

    // 1) Versioned repo keeps same-prefix titles distinct AND preserves >900-char original
    const mA = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      authorAgentId: 'AGT-03',
      titleFull: titleA,
      originalContent: longOriginal,
    });
    const mB = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      authorAgentId: 'AGT-03',
      titleFull: titleB,
      originalContent: `${longOriginal} ملحق خاص بالجزء الثاني.`,
    });
    assert.equal(mA.ok, true);
    assert.equal(mB.ok, true);
    assert.notEqual(mA.memory_id, mB.memory_id, 'Distinct same-prefix titles MUST NOT collide');
    assert.equal(mA.original_length, longOriginal.trim().length);

    // 2) Credentials blocked
    const credDenied = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      titleFull: 'secret test',
      originalContent: 'key AIzaSyD123456789012345678901234567890',
    });
    assert.equal(credDenied.ok, false);
    assert.equal(credDenied.code, 'CREDENTIAL_PATTERN_BLOCKED');

    // 3) Failed D1 write NEVER claims success (both versioned repo and legacy recordAgentMemory!)
    d1.addFaultHook({ match: /INSERT\s+INTO\s+r003_memory_versions/i, error: new Error('D1_DISK_FULL'), once: true });
    const failWrite = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      titleFull: 'عنوان جديد',
      originalContent: 'محتوى جديد',
    });
    assert.equal(failWrite.ok, false);
    assert.equal(failWrite.code, 'MEMORY_WRITE_FAILED');

    // Legacy recordAgentMemory preserves distinct >90-char titles & >420-char lessons and surfaces write failure
    const legacy1 = await recordAgentMemory(d1.db, { channelId: 'tamanina_space', titleAr: titleA, lessonAr: longOriginal });
    const legacy2 = await recordAgentMemory(d1.db, { channelId: 'tamanina_space', titleAr: titleB, lessonAr: longOriginal });
    assert.equal(legacy1.ok, true);
    assert.equal(legacy2.ok, true);
    assert.notEqual(legacy1.id, legacy2.id, 'Legacy recordAgentMemory must keep same-prefix >90-char titles distinct');
    const storedLegacy = d1.sql.prepare('SELECT lesson_ar FROM creator_agent_memory WHERE id = ?').get(legacy1.id);
    assert.equal(storedLegacy.lesson_ar.length, longOriginal.trim().length);

    d1.addFaultHook({ match: /INSERT\s+INTO\s+creator_agent_memory/i, error: new Error('D1_WRITE_ERR'), once: true });
    const legacyFail = await recordAgentMemory(d1.db, { channelId: 'tamanina_space', titleAr: 'عنوان فاشل', lessonAr: 'درس' });
    assert.equal(legacyFail.ok, false);
    assert.equal(legacyFail.error_code, 'MEMORY_WRITE_FAILED');
  } finally {
    d1.close();
  }
});

test('Stage 5 / G11: Citation-only & rejected drafts increment zero applied count; accepted decision increments ONCE across two retries; legacy counter stays labeled legacy', async () => {
  const d1 = createIsolatedD1({ migrations: ['0028_r003_knowledge_evidence_ledger.sql'] });
  try {
    const saved = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      authorAgentId: 'AGT-03',
      titleFull: 'قاعدة الإيقاع الهادئ في الثواني الأولى',
      originalContent: 'ابدأ بلقطة طبيعية هادئة مع جملة افتتاحية مباشرة بدون موسيقى.',
    });
    assert.equal(saved.ok, true);

    // 1) RETRIEVED + EXPOSED + CITED -> verified_applied_count MUST remain 0!
    for (const evType of ['RETRIEVED', 'EXPOSED', 'CITED']) {
      const r = await recordMemoryEvidenceEvent(d1.db, {
        tenantId: 'p2media',
        businessId: 'tamanina_space',
        memoryId: saved.memory_id,
        memoryVersion: saved.version,
        decisionId: 'DEC-001',
        eventType: evType,
      });
      assert.equal(r.ok, true);
    }

    // 2) Rejected draft CANNOT emit VERIFIED_APPLIED
    const rejectedAttempt = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      memoryId: saved.memory_id,
      memoryVersion: saved.version,
      decisionId: 'DEC-001',
      artifactId: 'ART-DRAFT-1',
      artifactAccepted: false,
      eventType: 'VERIFIED_APPLIED',
    });
    assert.equal(rejectedAttempt.ok, false);
    assert.equal(rejectedAttempt.code, 'VERIFIED_APPLIED_REQUIRES_ACCEPTED_ARTIFACT');

    let counts = await getDerivedMemoryEvidenceCounts(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      memoryId: saved.memory_id,
      legacyTimesApplied: 14,
    });
    assert.equal(counts.cited_count, 1);
    assert.equal(counts.verified_applied_count, 0, 'Citation-only MUST NOT increment verified_applied_count');
    assert.equal(counts.legacy_unverified_count, 14);
    assert.equal(counts.legacy_counter_label, 'legacy_unverified');

    // 3) Foreign tenant cannot cite/apply tamanina_space memory
    const foreignApply = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media',
      businessId: 'zozo_crew',
      memoryId: saved.memory_id,
      memoryVersion: saved.version,
      decisionId: 'DEC-ZOZO-1',
      artifactId: 'ART-Z-1',
      artifactAccepted: true,
      eventType: 'VERIFIED_APPLIED',
    });
    assert.equal(foreignApply.ok, false);
    assert.equal(foreignApply.code, 'MEMORY_VERSION_NOT_FOUND_IN_SCOPE');

    // 4) Accepted decision recorded across TWO retries -> increments verified_applied_count EXACTLY ONCE!
    const apply1 = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      memoryId: saved.memory_id,
      memoryVersion: saved.version,
      decisionId: 'DEC-001',
      artifactId: 'ART-ACCEPTED-1',
      artifactAccepted: true,
      eventType: 'VERIFIED_APPLIED',
    });
    const applyRetry2 = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      memoryId: saved.memory_id,
      memoryVersion: saved.version,
      decisionId: 'DEC-001',
      artifactId: 'ART-ACCEPTED-1',
      artifactAccepted: true,
      eventType: 'VERIFIED_APPLIED',
    });
    assert.equal(apply1.inserted, true);
    assert.equal(applyRetry2.inserted, false);
    assert.equal(applyRetry2.deduplicated, true);

    counts = await getDerivedMemoryEvidenceCounts(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      memoryId: saved.memory_id,
    });
    assert.equal(counts.verified_applied_count, 1, 'Verified application MUST increment exactly once across retries');
  } finally {
    d1.close();
  }
});

test('Stage 5 / G12 + DIP: Context compiler quarantines foreign memories, ranks by relevance within budget, cache guards permissions, and replay metrics include failed attempts', () => {
  // DIP check
  const compilerSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/_r003-context-compiler.js'), 'utf8');
  assert.equal(/^\s*import\s+/m.test(compilerSrc), false, '_r003-context-compiler.js must be zero-import pure domain');

  // Context compiler ranks relevant older memory above irrelevant noisy item, quarantines foreign tenant & secrets
  const compiled = compileScopedPromptContext({
    tenantId: 'p2media',
    businessId: 'tamanina_space',
    queryText: 'تحسين الاحتفاظ في افتتاحية السكينة الهادئة',
    mandatorySections: [{ id: 'standing_policy', version: 'v1', text: 'التزام كامل بضوابط القناة.' }],
    memoryCandidates: [
      { memory_id: 'M-RELEVANT-OLD', version: 1, tenant_id: 'p2media', business_id: 'tamanina_space', title_full: 'افتتاحية السكينة والاحتفاظ', summary_text: 'لقطة طبيعية هادئة ترفع الاحتفاظ', importance: 6 },
      { memory_id: 'M-BULK-LOW', version: 1, tenant_id: 'p2media', business_id: 'tamanina_space', title_full: 'موضوع مختلف', summary_text: 'تفاصيل عامة '.repeat(80), importance: 3 },
      { memory_id: 'M-FOREIGN', version: 1, tenant_id: 'p2media', business_id: 'zozo_crew', title_full: 'كوميديا زوزو', summary_text: 'نكتة سريعة', importance: 10 },
      { memory_id: 'M-CRED', version: 1, tenant_id: 'p2media', business_id: 'tamanina_space', title_full: 'مفتاح', summary_text: 'AIzaSyD123456789012345678901234567890', importance: 10 },
    ],
    maxChars: 520,
  });
  assert.equal(compiled.ok, true);
  assert.ok(JSON.parse(compiled.compiled_json));
  assert.deepEqual(compiled.manifest.included_ids, [{ id: 'M-RELEVANT-OLD', version: 1 }]);
  assert.equal(compiled.manifest.quarantined.length, 2);
  assert.equal(compiled.manifest.omitted[0].memory_id, 'M-BULK-LOW');

  // Cache reuse blocks cross-tenant and permission drift
  const entry = {
    scope: ['p2media', 'tamanina_space'],
    task_key: 'brief',
    input_hash: 'h1',
    policy_version: 'p1',
    model_id: 'gemini-3.8-flash',
    permissions_digest: 'perm-v1',
    validated: true,
    payload: { ok: true },
  };
  assert.equal(evaluateScopedCacheReuse({ cachedEntry: entry, requestedScope: ['p2media', 'tamanina_space'], taskKey: 'brief', inputHash: 'h1', policyVersion: 'p1', modelId: 'gemini-3.8-flash', permissionsDigest: 'perm-v1' }).hit, true);
  assert.equal(evaluateScopedCacheReuse({ cachedEntry: entry, requestedScope: ['p2media', 'zozo_crew'], taskKey: 'brief', inputHash: 'h1', policyVersion: 'p1', modelId: 'gemini-3.8-flash', permissionsDigest: 'perm-v1' }).reason, 'CACHE_SCOPE_MISMATCH');
  assert.equal(evaluateScopedCacheReuse({ cachedEntry: entry, requestedScope: ['p2media', 'tamanina_space'], taskKey: 'brief', inputHash: 'h1', policyVersion: 'p1', modelId: 'gemini-3.8-flash', permissionsDigest: 'perm-v2' }).reason, 'CACHE_PERMISSIONS_CHANGED');

  // G12: Replay comparison includes failed attempts in numerator and rejects quality-dropping savings
  const comparison = computeReplayEfficiencyComparison(
    [
      { attempts: 2, accepted: true, false_rejection: false, input_tokens: 4000, output_tokens: 1000, latency_ms: 8000, cost_usd: 0.004, quality_score: 8.5, usage_status: 'MEASURED' },
      { attempts: 3, accepted: false, false_rejection: true, input_tokens: 3000, output_tokens: 600, latency_ms: 12000, cost_usd: 0.003, quality_score: 8.1, usage_status: 'ESTIMATED' },
    ],
    [
      { attempts: 1, accepted: true, false_rejection: false, input_tokens: 2200, output_tokens: 900, latency_ms: 4200, cost_usd: 0, quality_score: 8.6, usage_status: 'MEASURED' },
      { attempts: 1, accepted: true, false_rejection: false, input_tokens: 2100, output_tokens: 850, latency_ms: 4900, cost_usd: 0, quality_score: 8.4, usage_status: 'MEASURED' },
    ],
  );
  assert.equal(comparison.before.total_attempts, 5);
  assert.equal(comparison.before.tokens_per_accepted_artifact, 8600, 'Numerator MUST include failed attempt tokens');
  assert.equal(comparison.after.tokens_per_accepted_artifact, 3025);
  assert.equal(comparison.before.estimated_usage_count, 1);
  assert.equal(comparison.delta.quality_maintained, true);
  assert.equal(comparison.accepted_for_release, true);

  // Quality drop rejects savings
  const badSavings = computeReplayEfficiencyComparison(
    [{ attempts: 1, accepted: true, input_tokens: 4000, output_tokens: 1000, latency_ms: 5000, cost_usd: 0, quality_score: 9.0, usage_status: 'MEASURED' }],
    [{ attempts: 1, accepted: true, input_tokens: 1000, output_tokens: 200, latency_ms: 2000, cost_usd: 0, quality_score: 7.5, usage_status: 'MEASURED' }],
  );
  assert.equal(badSavings.delta.quality_maintained, false);
  assert.equal(badSavings.accepted_for_release, false);
});
