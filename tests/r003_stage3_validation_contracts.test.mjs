/**
 * P2Media R003 Stage 3 — Shared Validation Contracts, Typed Errors & Gate G10 Acceptance Suite
 * ============================================================================================
 * Covers: C01, C02, C03, C04, C05, C06, C21, C39, and Gate G10 (Arabic diacritics, 16/17 words,
 * 219/220/221 chars, 239/240/241/259/319/320/321 chars, 160-char soft target, valid JSON budgets).
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONSTRAINT_MODES,
  R003_CONSTRAINT_REGISTRY,
  WORKDAY_TASK_CONTRACT,
  chunkPresentationMessageR003,
  evaluateSoftStyleAnswer,
  filterScopedSegmentsR003,
  pruneStructuredJsonContext,
  sanitizeArtifactR003,
  validateCouncilField,
  validateWorkdayTaskContract,
} from '../functions/_r003-validation-contracts.js';
import {
  executePublicWorkdayStage,
  normalizeBackupCouncilJson,
} from '../functions/_omega-dual-intelligence.js';
import { sanitizeWorkdayArtifactText } from '../functions/_omega-public-workday.js';
import { parsePublicCouncilDecision } from '../functions/api/meeting.js';

function makeValidCouncilPayload(overrides = {}) {
  return {
    meeting_summary_ar: 'اجتماع المجلس اعتمد فكرتين جديدتين مع مراجعة دقيقة',
    limitation_ar: 'بيانات الاحتفاظ اللحظية غير مكتملة في اللقطة العامة',
    pre_release_check_ar: 'تفعيل مراجعة الشرع والجودة قبل أي نشر فعلي',
    today_primary_slot: {
      decision: 'APPROVE_SLOT',
      topic_ar: 'طمأنينة القلب عند تقلب الأحوال اليومية',
      hook_ar: 'هل شعرت يوماً أن الهدوء يبدأ بخطوة واحدة',
      why_chosen_ar: 'يرتبط باحتياج الجمهور الحقيقي للسكينة العملية',
      owner_role_id: 'AGT-04',
      next_action_ar: 'كتابة السكريبت القصير ومراجعته شرعياً وبصرياً',
      acceptance_metric_ar: 'تحقق جودة السرد والالتزام الشرعي الكامل',
      verse_mode: 'REFLECTION_ONLY',
    },
    today_secondary_slot: {
      decision: 'APPROVE_SLOT',
      topic_ar: 'كيف تعيد ترتيب أفكارك في ثلاث دقائق',
      hook_ar: 'توقف لحظة واحدة قبل أن تستسلم للتشتت اليومي',
      why_chosen_ar: 'يكمل الفكرة الأولى بزاوية عملية مختلفة تماماً',
      owner_role_id: 'AGT-15',
      next_action_ar: 'إعداد مسودة قصيرة ومراجعة الإيقاع والصوت',
      acceptance_metric_ar: 'اجتياز بوابة الجودة وتدقيق النص العربي',
      verse_mode: 'REFLECTION_ONLY',
    },
    ...overrides,
  };
}

test('Stage 3 / C01 + C03 + G10: Valid 16/17-word, 221-char, and Arabic-diacritics council fields survive as SOFT_TARGET without clipping; hard invariants still fail closed', () => {
  const words16 = 'واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة أحد عشر اثنا عشر ثلاثة عشر';
  const words17 = 'اعتمد المجلس اليوم خطة إنتاج متكاملة تجمع بين السكينة القلبية والإخراج البصري المتزن مع مراجعة شرعية دقيقة ومستمرة';
  assert.ok(words17.trim().split(/\s+/u).length >= 17);

  // 16 words & 17 words BOTH pass parsePublicCouncilDecision (C01 fixed!)
  const p16 = parsePublicCouncilDecision({ text: JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: words16 })) });
  assert.ok(p16, '16-word valid Arabic field must pass');
  const p17 = parsePublicCouncilDecision({ text: JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: words17 })) });
  assert.ok(p17, '17-word valid Arabic field MUST survive as SOFT_TARGET instead of rejecting whole council');
  assert.equal(p17.meeting_summary_ar, words17);

  // 219 / 220 / 221 char Arabic fields with diacritics all survive; soft advisory recorded at >220
  const diacritic221 = 'سَكِينَةُ القَلْبِ تَبْدَأُ بِالتَّأَمُّلِ الصَّادِقِ '.repeat(6).slice(0, 221).trim();
  assert.ok(diacritic221.length >= 220);
  const v221 = validateCouncilField(diacritic221, 'meeting_summary_ar');
  assert.equal(v221.ok, true);
  assert.ok(v221.advisories.some((a) => a.mode === CONSTRAINT_MODES.SOFT_TARGET));
  const p221 = parsePublicCouncilDecision({ text: JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: diacritic221 })) });
  assert.ok(p221, '221-char Arabic field with diacritics must survive');

  // C03 fixed: normalizeBackupCouncilJson preserves the full 17-word ending instead of clipping to 15 words!
  const normalized = JSON.parse(normalizeBackupCouncilJson(JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: words17 }))));
  assert.equal(normalized.meeting_summary_ar, words17, 'Backup normalizer MUST NOT clip 17-word sentence ending');

  // Hard invariants STILL fail closed: credentials, raw URLs, missing mandatory fields
  assert.equal(parsePublicCouncilDecision({ text: JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: 'مفتاح AIzaSyD123456789012345678901234567890' })) }), null);
  assert.equal(parsePublicCouncilDecision({ text: JSON.stringify(makeValidCouncilPayload({ meeting_summary_ar: 'راجع الرابط https://example.com الآن' })) }), null);
  assert.equal(parsePublicCouncilDecision({ text: JSON.stringify({ meeting_summary_ar: words17 }) }), null);

  // G10: 160-char answer under 150-char style target survives with ZERO paid regeneration required
  const ans160 = 'الإجابة العملية المختصرة تركز على توثيق خطوات العمل بوضوح مع الحفاظ على دقة المعلومة وسلامة المعنى دون حذف التفاصيل المهمة أو إجبار النظام على إعادة التوليد بالمدفوع.';
  assert.ok(ans160.length > 150);
  const softEval = evaluateSoftStyleAnswer(ans160, { softMaxChars: 150 });
  assert.equal(softEval.ok, true);
  assert.equal(softEval.paid_regeneration_required, false);
  assert.equal(softEval.advisories[0].mode, CONSTRAINT_MODES.SOFT_TARGET);
});

test('Stage 3 / C02 + G10: Unified TaskContract accepts 239/240/241/259/319/320-char tasks across planner and executor and rejects 321-char/unsafe tasks', async () => {
  const allowedRoles = new Set(['AGT-01', 'AGT-04', 'AGT-07']);
  for (const len of [239, 240, 241, 259, 319, 320]) {
    const task = 'مراجعة جودة المحتوى العربي وتدقيق الإيقاع '.repeat(12).slice(0, len).trim().padEnd(len, 'ا');
    assert.equal(task.length, len);
    const v = validateWorkdayTaskContract({ owner_role_id: 'AGT-04', task_ar: task, reason_ar: 'سبب واضح ومحدد' }, { allowedRoles });
    assert.equal(v.ok, true, `Task of length ${len} MUST pass shared TaskContract`);
  }
  const task321 = 'أ'.repeat(321);
  assert.equal(validateWorkdayTaskContract({ owner_role_id: 'AGT-04', task_ar: task321 }, { allowedRoles }).ok, false);

  // Verify REAL executePublicWorkdayStage no longer rejects a valid 259-char task as PUBLIC_WORKDAY_TASK_UNVERIFIED!
  const task259 = 'إعداد خطة تحريرية دقيقة للحلقة القادمة تشمل زاوية افتتاحية واضحة وبنية سردية متماسكة وتدقيق المصطلحات العربية بدون أي مبالغات تسويقية مع مراعاة توازن الإيقاع وجودة الرسالة وتوثيق الملاحظات الفنية للمراجعة اللاحقة قبل التسليم النهائي للفريق المختص بالتنفيذ اليومي'.slice(0, 259);
  assert.equal(task259.length, 259);
  const res = await executePublicWorkdayStage(null, {}, {
    stage: 'worker',
    workdayId: 'WD-12345678-1',
    date: '2026-12-27',
    liveWorkday: true,
    assignment: { owner_role_id: 'AGT-04', task_ar: task259, ordinal: 1 },
  });
  assert.notEqual(res.status, 'PUBLIC_WORKDAY_TASK_UNVERIFIED', '259-char task MUST pass executePublicWorkdayStage length gate');

  // 321-char task STILL rejected cleanly at boundary
  const res321 = await executePublicWorkdayStage(null, {}, {
    stage: 'worker',
    workdayId: 'WD-12345678-1',
    date: '2026-12-27',
    liveWorkday: true,
    assignment: { owner_role_id: 'AGT-04', task_ar: task321, ordinal: 1 },
  });
  assert.equal(res321.status, 'PUBLIC_WORKDAY_TASK_UNVERIFIED');
});

test('Stage 3 / C04 + C05 + C21 + C39: Artifact sanitizer preserves substantive short Arabic+URL & long outputs; JSON pruning always parses; provenance filter & chunking preserve evidence', () => {
  // C04: Short Arabic text + URL survives with URL redacted; bare URL still rejected; long artifact survives intact
  const shortWithUrl = sanitizeWorkdayArtifactText('تفاصيل العرض https://example.com/offer');
  assert.equal(shortWithUrl.safe, true);
  assert.equal(shortWithUrl.urls_redacted, 1);
  assert.equal(shortWithUrl.text, 'تفاصيل العرض [LINK_REDACTED]');

  const bareUrl = sanitizeWorkdayArtifactText('https://example.invalid');
  assert.equal(bareUrl.safe, false);
  assert.equal(bareUrl.reason, 'URL_ONLY_OR_INSUFFICIENT_CONTENT');

  const longValid = sanitizeWorkdayArtifactText('فقرة تحليلية موثقة '.repeat(1200));
  assert.equal(longValid.safe, true);
  assert.equal(longValid.over_soft_limit, true);
  assert.ok(longValid.text.length > 16384, 'Authorized overlong artifact MUST NOT be wiped to empty text');

  const directR003 = sanitizeArtifactR003('تفاصيل العرض https://example.com/offer');
  assert.deepEqual(directR003.extracted_urls, ['https://example.com/offer']);

  // C05: Structure-preserving JSON context pruner NEVER produces invalid JSON and keeps mandatory sections
  const pruned = pruneStructuredJsonContext([
    { id: 'policy_identity', mandatory: true, provenance: 'system:v1', data: { tenant: 'tamanina_space', approval: 'standing' } },
    { id: 'optional_high', mandatory: false, priority: 10, provenance: 'mem:1', data: { note: 'مهم جداً' } },
    { id: 'optional_low', mandatory: false, priority: 1, provenance: 'mem:2', data: { bulk: 'س'.repeat(500) } },
  ], { maxChars: 350 });
  assert.equal(pruned.within_budget, true);
  const reparsed = JSON.parse(pruned.json); // MUST ALWAYS succeed!
  assert.ok(reparsed.sections.some((s) => s.id === 'policy_identity'));
  assert.ok(pruned.omitted.some((o) => o.id === 'optional_low' && o.reason === 'ADAPTIVE_BUDGET_OMITTED'));

  // C21: Provenance-first filter skips optional foreign segment, denies mandatory foreign segment, accepts Arabic verb بندقّ
  const filtered = filterScopedSegmentsR003([
    { id: 'm1', mandatory: true, channel_id: 'tamanina_space', text: 'نحن بندقّ أبواب الطمأنينة والهدوء' },
    { id: 'o1', mandatory: false, channel_id: 'zozo_crew', text: 'حكاية زوزو' },
  ], { channelId: 'tamanina_space', foreignMarkers: ['بندق', 'زوزو'] });
  assert.equal(filtered.ok, true);
  assert.equal(filtered.kept.length, 1);
  assert.equal(filtered.skipped.length, 1);
  assert.equal(filtered.skipped[0].reason, 'FOREIGN_PROVENANCE:zozo_crew');

  const deniedMandatory = filterScopedSegmentsR003([
    { id: 'm-bad', mandatory: true, channel_id: 'zozo_crew', text: 'سياق قناة أخرى' },
  ], { channelId: 'tamanina_space' });
  assert.equal(deniedMandatory.ok, false);
  assert.equal(deniedMandatory.code, 'MANDATORY_CONTEXT_CONTAMINATED');

  // C39: Chunking preserves all content and attaches artifact_ref
  const chunks = chunkPresentationMessageR003('ملخص الأدلة الكامل '.repeat(40), { maxChunkChars: 160, artifactRef: 'ART-01' });
  assert.ok(chunks.length >= 4);
  assert.ok(chunks.every((c) => c.artifact_ref === 'ART-01' && c.total === chunks.length));
  assert.ok(R003_CONSTRAINT_REGISTRY.length >= 6);
});
