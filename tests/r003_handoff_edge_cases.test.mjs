import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  R003_HANDOFF_BRIDGE_VERSION,
  classifyWorkdayVerdictSignal,
  extractKeySignalClauses,
  normalizeWorkdayTasks,
  resolveEffectiveWorkdayTopic,
  compileWorkdayStudioHandoff,
} from '../functions/_r003-handoff-bridge.js';
import { planVerdicts } from '../functions/_studio-remediation.js';
import { evaluateAutonomousWorkdayReleaseDecision } from '../functions/_omega-autonomous-institution.js';
import { workdayPeerContext } from '../functions/_omega-public-workday.js';
import { reviewStudioDraft } from '../functions/api/episodes.js';

function makeTask(ordinal, role, textAr, { taskAr = '', slot = null, review = false } = {}) {
  return {
    id: `TASK-${ordinal}-${role}`,
    data: {
      ordinal,
      task_id: `TASK-${ordinal}-${role}`,
      owner_role_id: role,
      task_ar: taskAr || `مهمة رقم #${ordinal} للموظف ${role}`,
      slot,
      review,
      artifact: {
        employee_id: role,
        text_ar: textAr,
        receipt: { response_id: `resp-${ordinal}`, cost_usd: 0 },
      },
    },
  };
}

test('Handoff E2E-01: Exact 14-task real incident — Salma #2 >320-char warning, Kareem #9 rejection, Yara #13 spec, and Layla #14 REJECT / HOLD survive intact and block unsafe release', () => {
  const preambleSalma = 'ملاحظة حدود البيانات: تم فحص آخر 10 حلقات منشورة على القناة بتوقيت القاهرة وفق الأرقام المتاحة فقط في سجل القياسات الرسمية بدون استنتاج غير موثق أو خلط مع قنوات أخرى. تم التحقق من حداثة البيانات واستبعاد الحلقات غير المنشورة وتصنيف الأداء حسب نوع القصة والهوك البصري والغلاف والتباين اللوني ومدة المشاهدة الأولية في أول ثانيتين قبل استخلاص التوصية التنفيذية للفريق اليوم. ';
  assert.ok(preambleSalma.length > 340, 'Salma preamble must exceed the legacy 320-char truncation cliff');

  const salmaText = `${preambleSalma}\nتحذير حاسم: نمط «جار قديم علّمني» جاب أضعف مشاهدات وCTR في القناة (154 و14 مشاهدة مقابل 846 لـ «ثانيتين سكوت»). يجب رفض قصة الجار القديم تماماً والالتزام بخلفيات نظيفة وتباين عالٍ (#101820 + #F5F1E8).`;
  const khaledPreamble = 'تقييم تنافسي ومراجعة نمط المحتوى اليومي وفق خريطة الـ Viral Hooks المصرية واتجاهات الجمهور الحالية في فئة الطمأنينة والتأمل القصير ومقارنة منحنى الاحتفاظ بين القصص المكررة والزوايا الإنسانية المباشرة دون أي حشو أو تعميم. تم فحص 8 عينات متتالية من آخر أسبوعين ومقارنة نسب الإكمال والتعليقات التلقائية والمشاركات عبر واتساب. ';
  assert.ok(khaledPreamble.length > 320);

  const completedTasks = [
    makeTask(1, 'AGT-12', 'جرد تشغيل الصباح: القناة جاهزة والموارد ضمن الحد الآمن.'),
    makeTask(2, 'AGT-03', salmaText, { taskAr: 'فحص أداء الفيديوهات السابقة وتحديد الأنماط الضعيفة والناجحة' }),
    makeTask(3, 'AGT-06', 'توجيه هندسة الصوت: خلفية طبيعية هادئة بدون موسيقى نهائياً.'),
    makeTask(4, 'AGT-13', 'مراجعة العامية المصرية الدافئة ومنع افتتاحيات الذكاء الاصطناعي المكررة.'),
    makeTask(5, 'AGT-02', `${khaledPreamble}\nنؤيد تحذير سلمى (#2) ونرفض قصة «جار قديم علّمني» لضعف CTR وتكرار النمط.`),
    makeTask(6, 'AGT-09', 'توقيت النشر الأنسب بتوقيت القاهرة: 18:30 لتجنب تزاحم الجدول.'),
    makeTask(7, 'AGT-08', 'باقة SEO المعتمدة: وسوم دقيقة مرتبطة بالصمت وضبط الغضب. العنوان المقترح: «ثانيتين سكوت غيّروا حياتي»'),
    makeTask(8, 'AGT-15', 'إخراج بصري: كادر سينمائي مفتوح وحركة كاميرا هادئة push_in.'),
    makeTask(9, 'AGT-01', 'القرار النهائي من كريم (#9): نعتمد تحذير سلمى (#2) وخالد (#5) ونرفض قصة «جار قديم علّمني» تماماً. التعديلات التلاتة الإلزامية قبل أي تسليم: (1) استبدال موضوع الجار القديم بموقف إنساني مباشر؛ (2) تطبيق تباين #101820 + #F5F1E8؛ (3) بدء الهوك بسؤال إنساني في أول ثانيتين.', { review: true }),
    makeTask(10, 'AGT-14', 'تدقيق الامتثال العام والروابط: صفر روابط خارجية أو خلط قنوات.'),
    makeTask(11, 'AGT-02', 'متابعة تنفيذ توصيات #9: التحقق من غياب أي أثر لنمط الجار القديم.'),
    makeTask(12, 'AGT-04', 'مسودة مبدئية قبل تطبيق تعديلات #9 التلاتة.'),
    makeTask(13, 'AGT-05', 'مواصفة يارا النهائية (#13): خلفية نظيفة #101820 ونص #F5F1E8 مع غلاف 3 كلمات فقط وتباين عالٍ.'),
    makeTask(14, 'AGT-11', 'مراجعة بوابة الجودة النهائية (#14): قرار البوابة: **REJECT / HOLD** — أرفض تمرير الحلقة للاستوديو من غير تنفيذ التعديلات التلاتة الإلزامية بتوع كريم في #9.'),
  ];

  const mtgDec = {
    today_primary_slot: {
      topic_ar: 'حكاية جار قديم علّمني معنى الصبر',
      approved_title_ar: 'جار قديم علّمني سر الراحة',
    },
  };

  // 1) planVerdicts MUST catch Layla #14 `REJECT / HOLD` as HARD_HOLD (never APPROVE_SLOT)
  const verdicts = planVerdicts(mtgDec, completedTasks);
  assert.equal(verdicts.primary, 'HARD_HOLD', `Expected HARD_HOLD from Layla #14, got ${JSON.stringify(verdicts)}`);

  // 2) evaluateAutonomousWorkdayReleaseDecision MUST block release even if replacement=true
  const gateNoReplace = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: mtgDec.today_primary_slot.topic_ar,
    replacement: false,
    workdayJson: {},
    completedTasks,
    recentTitles: [],
  });
  assert.equal(gateNoReplace.decision, 'REJECT');
  assert.equal(gateNoReplace.code, 'WORKDAY_TASK_COMPLIANCE_VETO');

  const gateWithReplace = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: '',
    replacement: true,
    workdayJson: {},
    completedTasks,
    recentTitles: [],
  });
  assert.equal(gateWithReplace.decision, 'REJECT', 'Explicit Layla #14 REJECT / HOLD must still block even under replacement=true');
  assert.equal(gateWithReplace.decided_by, 'AGT-11');

  // 3) compileWorkdayStudioHandoff MUST preserve ALL 14 tasks, Salma's post-320 warning, Kareem #9, Yara #13, Layla #14, and reject stale morning topic!
  const handoff = compileWorkdayStudioHandoff({
    completedTasks,
    workdayHistory: [],
    workdayJson: { workday_id: 'WD-2026-12-27' },
    mtgDec,
    slot: 'primary',
    replacement: false,
  });

  assert.equal(handoff.exposure_manifest.compiler_version, R003_HANDOFF_BRIDGE_VERSION);
  assert.equal(handoff.exposure_manifest.total_tasks_seen, 14);
  assert.equal(handoff.exposure_manifest.critical_tasks_dropped, 0);
  for (const ord of [2, 5, 7, 9, 11, 13, 14]) {
    assert.ok(
      handoff.exposure_manifest.tasks_included_ordinals.includes(ord),
      `Task #${ord} MUST be delivered to writer, got ordinals=${JSON.stringify(handoff.exposure_manifest.tasks_included_ordinals)}`
    );
  }
  assert.match(handoff.specialist_brief_ar, /154 و14 مشاهدة مقابل 846/, 'Salma #2 metric warning past char 320 MUST survive');
  assert.match(handoff.specialist_brief_ar, /التعديلات التلاتة الإلزامية/, 'Kareem #9 mandatory edits MUST survive');
  assert.match(handoff.specialist_brief_ar, /#101820/, 'Yara #13 palette spec MUST survive');
  assert.match(handoff.specialist_brief_ar, /REJECT \/ HOLD/, 'Layla #14 REJECT / HOLD MUST survive');
  assert.equal(handoff.topic_resolution.morning_topic_rejected_by_workday, true);
  assert.equal(handoff.topic_resolution.effective_replacement, true);
  assert.equal(handoff.topic_resolution.effective_topic_ar, '', 'Stale rejected morning topic must NOT be fed as effective topic');

  // 4) Reviewer notes for Hajar (AGT-07) MUST ALSO carry #2, #9, #14 and morning-topic rejection!
  const revJoined = handoff.reviewer_handoff_notes.join('\n');
  assert.match(revJoined, /مقترح الفجر القديم/);
  assert.match(revJoined, /154 و14 مشاهدة مقابل 846/);
  assert.match(revJoined, /التعديلات التلاتة/);
  assert.match(revJoined, /REJECT \/ HOLD/);
});

test('Handoff E2E-02: Kareem #9 workday override replaces stale morning topic AND Layla #14 APPROVE passes without false positive', () => {
  const completedTasks = [
    makeTask(2, 'AGT-03', 'تحذير: قصة «جار قديم علّمني» ضعيفة (154 مشاهدة مقابل 846 لـ ثانيتين سكوت).'),
    makeTask(5, 'AGT-02', 'نؤيد استبدال فكرة الجار القديم بزاوية لحظة الصمت قبل الغضب.'),
    makeTask(9, 'AGT-01', JSON.stringify({
      decision_ar: 'نرفض نمط جار قديم علّمني القديم ونعتمد الموضوع البديل الجديد للخانة الأولى مع التباين العالي.',
      approved_topic_ar: 'ثانيتين سكوت قبل الرد في لحظة الغضب',
      slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' },
    }), { review: true }),
    makeTask(13, 'AGT-05', 'مواصفة التصميم النهائية: #101820 + #F5F1E8 وتكوين نظيف.'),
    makeTask(14, 'AGT-11', 'تم التحقق من تطبيق التعديلات التلاتة من مهمة #9. قرار البوابة: APPROVE — جاهز للتسليم للاستوديو.'),
  ];

  const mtgDec = {
    today_primary_slot: { topic_ar: 'حكاية جار قديم علّمني الصبر', approved_title_ar: 'جار قديم علّمني' },
  };

  assert.deepEqual(planVerdicts(mtgDec, completedTasks), { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' });
  const gate = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: 'ثانيتين سكوت قبل الرد في لحظة الغضب',
    replacement: false,
    workdayJson: {},
    completedTasks,
    recentTitles: [],
  });
  assert.equal(gate.decision, 'APPROVE', JSON.stringify(gate));

  const handoff = compileWorkdayStudioHandoff({ completedTasks, mtgDec, slot: 'primary' });
  assert.equal(handoff.topic_resolution.topic_source, 'workday_override');
  assert.equal(handoff.topic_resolution.topic_overridden_by_workday, true);
  assert.equal(handoff.topic_resolution.effective_replacement, false);
  assert.equal(handoff.topic_resolution.effective_topic_ar, 'ثانيتين سكوت قبل الرد في لحظة الغضب');
});

test('Handoff Edge-03: Adversarial verdict matrix — non-standard REJECT / HOLD forms, negated mentions, and chronological ordinal precedence', () => {
  const hardHoldInputs = [
    '**REJECT / HOLD** — ناقص تعديلات #9',
    'HOLD / REJECT لحين تعديل المقدمة',
    'Verdict: HOLD',
    'قرار البوابة: تعليق التسليم لحين مراجعة هاجر',
    'إيقاف التسليم حتى تنفيذ التعديلات التلاتة',
    'مرفوض حتى استبدال الفكرة المكررة',
    JSON.stringify({ verdict: 'REJECT / HOLD', reason_ar: 'معلق' }),
    JSON.stringify({ decision: 'HOLD', slot: 'primary' }),
    '```json\n{"gate_verdict":"HOLD_FOR_PRODUCTION_RELEASE","notes_ar":"موقوف"}\n```',
  ];
  for (const sample of hardHoldInputs) {
    const sig = classifyWorkdayVerdictSignal(sample, { role: 'AGT-11', slot: 'primary' });
    assert.equal(sig.action, 'HARD_HOLD', `Expected HARD_HOLD for sample: ${sample}, got ${JSON.stringify(sig)}`);
  }

  // Negated mentions must NEVER trigger false holds
  const negated = 'اعتماد الخانة الأولى للتحرير، ومفيش HOLD_DAY ولا HARD_HOLD ولا رفض، وجاهز للتنفيذ.';
  const negSig = classifyWorkdayVerdictSignal(negated, { role: 'AGT-01', slot: 'primary' });
  assert.notEqual(negSig.action, 'HARD_HOLD');
  assert.notEqual(negSig.action, 'HOLD_DAY');

  // Chronological precedence: #9 Kareem approves primary, then LATER #14 Layla issues REJECT / HOLD -> MUST hold!
  const outOfOrderTasks = [
    makeTask(14, 'AGT-11', 'قرار البوابة: REJECT / HOLD — التعديلات لم تُنفّذ بعد.'),
    makeTask(9, 'AGT-01', JSON.stringify({ decision_ar: 'اعتماد أولي', slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' } }), { review: true }),
  ];
  const orderedVerdicts = planVerdicts({}, outOfOrderTasks);
  assert.equal(orderedVerdicts.primary, 'HARD_HOLD', 'Later ordinal #14 must take precedence even when input array is out of order');
});

test('Handoff Edge-04: Signal-preserving compaction preserves late warnings in 2,600-char artifacts AND quarantines leaked secrets', () => {
  const filler = 'مقدمة تحليلية روتينية حول سياق التشغيل العام وتفاصيل الجدول الزمني المرجعي للقناة. '.repeat(26);
  assert.ok(filler.length > 1800);
  const fullText = `${filler}\n\nتحذير نهائي مهم: نسبة النقر CTR هبطت إلى 1.2% في نمط الجار القديم (14 مشاهدة) مقابل 846 مشاهدة.\nقرار البوابة: REJECT / HOLD حتى تعديل الهوك بالكامل.`;

  const compacted = extractKeySignalClauses(fullText, { maxChars: 750, minCriticalFloor: 900 });
  assert.equal(compacted.compacted, true);
  assert.ok(compacted.text.length <= 1000, `Compacted text should stay bounded, got ${compacted.text.length}`);
  assert.match(compacted.text, /14 مشاهدة/);
  assert.match(compacted.text, /846 مشاهدة/);
  assert.match(compacted.text, /REJECT \/ HOLD/);

  // Secret quarantine check
  const secretTask = makeTask(4, 'AGT-10', 'بيان اختبار يحتوي مفتاح مسرب sk-or-v1-secretToken1234567890abcdef يجب حجبه');
  const cleanTask = makeTask(9, 'AGT-01', 'قرار سليم: اعتمدنا الموضوع الجديد بدون أي مفاتيح.');
  const normalized = normalizeWorkdayTasks([secretTask, cleanTask]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].ordinal, 9);
});

test('Handoff Edge-05: 22-task workday deduplicates history + omega_tasks without dropping any critical task', () => {
  const completedTasks = [];
  const workdayHistory = [];
  for (let i = 1; i <= 22; i += 1) {
    const role = i === 2 ? 'AGT-03' : (i === 9 ? 'AGT-01' : (i === 19 ? 'AGT-07' : (i === 22 ? 'AGT-11' : 'AGT-06')));
    const txt = i === 22
      ? 'مهمة #22 النهائية: مراجعة شاملة وتوصية بتعزيز التباين البصري في الغلاف.'
      : (i === 2 ? 'تحذير #2: تجنب التكرار في القصص القديمة (154 مقابل 846 مشاهدة).' : `مخرج روتيني رقم ${i} للموظف ${role}.`);
    completedTasks.push(makeTask(i, role, txt));
    if (i <= 10) {
      workdayHistory.push({
        job: { ordinal: i, owner_role_id: role, task_id: `TASK-${i}-${role}`, task_ar: `مهمة ${i}` },
        artifact: { employee_id: role, text_ar: txt, receipt: { response_id: `resp-${i}`, cost_usd: 0 } },
      });
    }
  }
  const handoff = compileWorkdayStudioHandoff({ completedTasks, workdayHistory, slot: 'primary' });
  assert.equal(handoff.exposure_manifest.total_tasks_seen, 22, 'Duplicates between history and omega_tasks must be merged');
  assert.equal(handoff.exposure_manifest.critical_tasks_dropped, 0);
  assert.ok(handoff.exposure_manifest.tasks_included_ordinals.includes(2));
  assert.ok(handoff.exposure_manifest.tasks_included_ordinals.includes(9));
  assert.ok(handoff.exposure_manifest.tasks_included_ordinals.includes(19));
  assert.ok(handoff.exposure_manifest.tasks_included_ordinals.includes(22));
});

test('Handoff Edge-06 (Seam 1): workdayPeerContext compacts boilerplate instead of dropping critical upstream warnings as OMITTED_CONTEXT_LIMIT', () => {
  const hugeDraft = 'فقرة مسودة طويلة غير تحذيرية تصف تفاصيل المشاهد والكادرات. '.repeat(260); // ~14,500 chars
  const salmaWarning = `${'مقدمة حدود بيانات القناة وفق آخر فحص. '.repeat(80)}\nتحذير حاسم من سلمى (#2): نمط الجار القديم جاب 14 مشاهدة مقابل 846 لـ ثانيتين سكوت — ممنوع تكراره!`;
  const history = [
    {
      job: { ordinal: 2, owner_role_id: 'AGT-03', depends_on: [] },
      artifact: { employee_id: 'AGT-03', text_ar: salmaWarning, receipt: { response_id: 'r-2' } },
    },
    {
      job: { ordinal: 12, owner_role_id: 'AGT-04', depends_on: [2] },
      artifact: { employee_id: 'AGT-04', text_ar: hugeDraft, receipt: { response_id: 'r-12' } },
    },
    {
      job: { ordinal: 13, owner_role_id: 'AGT-05', depends_on: [12] },
      artifact: { employee_id: 'AGT-05', text_ar: hugeDraft, receipt: { response_id: 'r-13' } },
    },
  ];
  // Layla (#14) has no explicit depends_on -> reverse chronological order hits huge #13 & #12 first, leaving tight budget for #2 Salma!
  const peers = workdayPeerContext(history, { ordinal: 14, owner_role_id: 'AGT-11' });
  const salmaPeer = peers.find((p) => p.task === 2);
  assert.equal(salmaPeer.status, 'COMPLETE', `Salma #2 must NOT be dropped as OMITTED_CONTEXT_LIMIT, got ${JSON.stringify(salmaPeer)}`);
  assert.match(salmaPeer.output, /846/, 'Salma #2 key metric warning MUST survive compaction in Seam 1');
});

test('Handoff Edge-07 (Seam 3): reviewStudioDraft bounds huge notes under 36k chars AND maps REJECT / HOLD to HARD_HOLD', async () => {
  let capturedPromptLen = 0;
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            decision: 'REJECT / HOLD',
            notes_ar: 'إيقاف ملزم لحين تطبيق تعديلات #9 التلاتة',
            revision_items: ['استبدال فكرة الجار القديم'],
          }),
        }],
      },
    }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const env = { GEMINI_API_KEY: 'test-key-offline-only', P2MEDIA_RUNTIME_ENV: 'test' };
  const hugeNotes = [
    '[قرار وردية ملزم]: رفض فكرة الجار القديم وتطبيق تعديلات #9.',
    'ملاحظة مطوّلة '.repeat(4500), // > 50,000 chars!
  ];
  const wrappedFetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    const txt = body?.contents?.[0]?.parts?.[0]?.text || '';
    capturedPromptLen = txt.length;
    return mockFetch(url, init);
  };
  const res = await reviewStudioDraft(env, null, 'tamanina_space', { title_ar: 'حلقة اختبار', script: { scenes: [{ voiceover: 'نص' }, { voiceover: 'نص 2' }] } }, hugeNotes, wrappedFetch);
  assert.ok(capturedPromptLen > 0 && capturedPromptLen <= 36000, `reviewStudioDraft must bound prompt <=36000 instead of skipping, got ${capturedPromptLen}`);
  assert.equal(res.error, 'HARD_HOLD', `REJECT / HOLD from Hajar must map to HARD_HOLD, got ${JSON.stringify(res)}`);
});

test('Handoff Architecture Guard-08: _r003-handoff-bridge.js imports only pure zero-I/O _r003-* domain modules and legacy slice(0, 6)/slice(0, 320) & 3-6 scene cap are retired', () => {
  const bridgeSrc = fs.readFileSync(new URL('../functions/_r003-handoff-bridge.js', import.meta.url), 'utf8');
  const imports = [...bridgeSrc.matchAll(/^import\s+.*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.ok(imports.every((spec) => /^\.\/_r003-[a-z0-9-]+\.js$/.test(spec)), `_r003-handoff-bridge.js may only import pure _r003-* domain modules, got ${JSON.stringify(imports)}`);

  const episodesSrc = [
    fs.readFileSync(new URL('../functions/api/episodes.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/media/release-workday-episodes.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/media/generate-episode-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.equal(episodesSrc.includes('completedTasks.slice(0, 6)'), false, 'Legacy completedTasks.slice(0, 6) must remain retired');
  assert.equal(episodesSrc.includes("String(t.data.artifact?.text_ar || '').slice(0, 320)"), false, 'Legacy 320-char blind artifact clipping must remain retired');
  assert.equal(episodesSrc.includes('من 3 إلى 6 مشاهد'), false, 'Rigid 3-to-6 scene ceiling in episodes.js prompt must remain retired');

  const meetingSrc = [
    fs.readFileSync(new URL('../functions/api/meeting.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/workday/convene-executive-meeting-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.equal(meetingSrc.includes('3 إلى 6 مشاهد'), false, 'Rigid 3-to-6 scene ceiling in meeting.js prompt must remain retired');
});
