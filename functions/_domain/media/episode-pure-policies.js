/**
 * P2Media Clean Architecture — Pure Episode Media Policies (Pure Domain)
 * ======================================================================
 * Pure zero-I/O, zero-import domain rules extracted from `functions/api/episodes.js`.
 */

export function truncateOnWordBoundary(text, maxLen = 48) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.55) ? cut.slice(0, lastSpace) : cut).trim();
}


export function sanitizeSpeakerSelfAttribution(scenes = []) {
  const OWN_TOKENS = {
    zozo: ['زوزو'],
    bondoq: ['بندق'],
    sambo: ['سمبو', 'سمبوسة'],
    tota: ['توتة', 'توتا'],
  };
  const SECOND_PERSON_MARKERS = [
    'يا ', 'اطلع', 'اطلعي', 'اسكت', 'اسكتي', 'إنت', 'إنتي', 'انت ', 'انتي',
    'ملكش', 'ملكيش', 'عليك', 'عليكي', 'خليك', 'خليكي', 'هات', 'هاتي',
  ];
  let fixesCount = 0;
  const cleaned = (Array.isArray(scenes) ? scenes : []).map((sc) => {
    if (!sc || typeof sc !== 'object') return sc;
    const cid = String(sc.character_id || '').trim().toLowerCase();
    const names = OWN_TOKENS[cid];
    let vo = String(sc.voiceover || '').trim();
    if (!names || !vo) return sc;
    let changed = false;
    for (const nm of names) {
      const vocRe = new RegExp(`يا\\s+${nm}(?![\\u0621-\\u064A])`, 'g');
      if (vocRe.test(vo)) {
        vo = vo.replace(vocRe, 'يا جدعان');
        changed = true;
      }
      if (vo.startsWith(nm) && SECOND_PERSON_MARKERS.some((m) => vo.includes(m))) {
        vo = vo.slice(nm.length).replace(/^[\s،,.:!؟-]+/, '').trim();
        changed = true;
      }
    }
    if (changed) {
      fixesCount += 1;
      return { ...sc, voiceover: vo };
    }
    return sc;
  });
  return { scenes: cleaned, fixes_count: fixesCount };
}


export const APPROVED_STUDIO_QA_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'google/gemini-3.8-flash',
  'deepseek/deepseek-v4.1-flash:free',
  'deepseek/deepseek-v4.1-flash',
]);

export function hasPassingStudioAvQa(qa) {
  return qa?.can_export_publish === true && qa.verdict === 'PASS'
    && qa.evidence_scope === 'FULL_AUDIOVISUAL_MODEL_REVIEW'
    && APPROVED_STUDIO_QA_MODELS.has(qa.model)
    && typeof qa.response_id === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(qa.response_id)
    && typeof qa.artifact_sha256 === 'string' && /^[a-f0-9]{64}$/.test(qa.artifact_sha256)
    && typeof qa.score === 'number' && qa.score >= 80 && qa.score <= 100
    && qa.lip_sync_ok === true && qa.pronunciation_ok === true && qa.captions_ok === true
    && Array.isArray(qa.issues) && qa.issues.length === 0;
}


export function extractApprovedAgt08Title(completedTasks = [], mtgSlot = null) {
  const explicitSlotTitle = String(mtgSlot?.approved_title_ar || '').trim();
  if (explicitSlotTitle.length >= 6 && explicitSlotTitle.length <= 72) return explicitSlotTitle;
  const agt08Tasks = (Array.isArray(completedTasks) ? completedTasks : [])
    .filter((t) => {
      const role = t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || '';
      return role === 'AGT-08';
    })
    .sort((a, b) => Number(b?.data?.ordinal || b?.ordinal || 0) - Number(a?.data?.ordinal || a?.ordinal || 0));
  for (const t of agt08Tasks) {
    const txt = String(t?.data?.artifact?.text_ar || t?.artifact?.text_ar || '');
    const m = txt.match(/\*{0,2}(?:العنوان النهائي|العنوان المعتمد|العنوان المقترح)\s*[:：]\*{0,2}\s*[«"']?([^\n»"']{6,72})[»"']?/);
    if (m && m[1]) {
      const cleaned = m[1].replace(/^\*+|\*+$/g, '').trim();
      if (cleaned.length >= 6 && cleaned.length <= 72) return cleaned;
    }
  }
  return '';
}


export function extractAgt05DesignSpec(completedTasks = []) {
  const artTasks = (Array.isArray(completedTasks) ? completedTasks : [])
    .filter((t) => ['AGT-05', 'AGT-15'].includes(t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || ''))
    .sort((a, b) => Number(b?.data?.ordinal || b?.ordinal || 0) - Number(a?.data?.ordinal || a?.ordinal || 0));
  if (!artTasks.length) return null;

  let bg = null;
  let accent = null;
  let text = null;
  let textPosition = null;
  let textAlign = null;
  let showOrnament = null;
  let preferredMotionMode = null;
  const sourceIds = [];

  for (const t of artTasks) {
    const txt = String(t?.data?.artifact?.text_ar || t?.artifact?.text_ar || '');
    if (!txt) continue;
    if (t?.id) sourceIds.push(t.id);

    // Prefer primary Version A section when AGT-05 writes an A/B spec so Version B doesn't overwrite A
    const verASlice = txt.split(/###\s*3\)\s*النسخة\s*B|##\s*النسخة\s*B/i)[0] || txt;

    if (!bg) {
      const mBg = verASlice.match(/(?:خلفية|الخلفية|bg)[^\n#]{0,60}(#[0-9A-Fa-f]{6})/i);
      if (mBg) bg = mBg[1].toUpperCase();
    }
    if (!text) {
      const mText = verASlice.match(/(?:النص|الخط|العنوان|عاجي|فاتح|text)[^\n#]{0,60}(#[0-9A-Fa-f]{6})/i);
      if (mText && mText[1].toUpperCase() !== bg) text = mText[1].toUpperCase();
    }
    if (!accent) {
      const mAcc = verASlice.match(/(?:شريط|كتلة|accent|تباين|إبراز|طيني|ذهبي|لون ثانوي)[^\n#]{0,60}(#[0-9A-Fa-f]{6})/i);
      if (mAcc && mAcc[1].toUpperCase() !== bg && mAcc[1].toUpperCase() !== text) accent = mAcc[1].toUpperCase();
    }
    if (!accent) {
      // Fallback: pick any distinct non-bg, non-text hex mentioned in the full AGT-05 spec (e.g. accent swatch)
      const allHex = [...txt.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
      const distinct = allHex.find((h) => h !== bg && h !== text && h !== '#000000' && h !== '#FFFFFF');
      if (distinct) accent = distinct;
    }

    if (!textPosition) {
      if (/الثلث العلوي|أعلى الإطار|أعلى الشاشة/.test(verASlice)) textPosition = 'top';
      else if (/الثلث السفلي|أسفل الإطار|أسفل الشاشة/.test(verASlice)) textPosition = 'bottom';
    }
    if (!textAlign) {
      if (/محاذاة يمين|الثلث الأيمن/.test(verASlice)) textAlign = 'right';
      else if (/المتمركز|توسيط/.test(verASlice)) textAlign = 'center';
    }
    if (showOrnament === null && /(?:بلا زخرفة|بدون زخرفة|بلا تفاصيل مشتّتة|بلا تفاصيل مشتتة)/.test(verASlice)) {
      showOrnament = false;
    }
    if (!preferredMotionMode) {
      if (/إنفوجرافيك|infographics|مقارنة رقمية|نسب مئوية/i.test(verASlice)) preferredMotionMode = 'infographics';
      else if (/خط زمني|timelines|تسلسل زمني/i.test(verASlice)) preferredMotionMode = 'timelines';
      else if (/مخطط متحرك|animated_diagrams|خريطة ذهنية/i.test(verASlice)) preferredMotionMode = 'animated_diagrams';
      else if (/سبورة بيضاء|whiteboard_animation|رسم يدوي خطي/i.test(verASlice)) preferredMotionMode = 'whiteboard_animation';
      else if (/موشن جرافيك|motion_board|kinetic_typography|تايبوجرافي حركي/i.test(verASlice)) preferredMotionMode = 'creative_cinematic_motion_graphics';
    }
  }

  if (!bg && !accent && !text && !textPosition && !textAlign && showOrnament === null && !preferredMotionMode) return null;
  return {
    palette: (bg || accent || text) ? {
      ...(bg ? { bg } : {}),
      ...(accent ? { accent } : {}),
      ...(text ? { text } : {}),
    } : null,
    ...(textPosition ? { text_position: textPosition } : {}),
    ...(textAlign ? { text_align: textAlign } : {}),
    ...(showOrnament !== null ? { show_ornament: showOrnament } : {}),
    ...(preferredMotionMode ? { preferred_motion_mode: preferredMotionMode } : {}),
    source_task_ids: sourceIds.slice(0, 4),
  };
}

/**
 * Autonomous Publish-Time Resolver (`resolveCollisionFreePublishSchedule`):
 * Honors ANY valid 24h Cairo `HH:MM` chosen independently by the Council or production pod
 * (`00:00–23:59`, no fixed `18:30`/`21:30` cage), and only shifts cleanly to the next open slot
 * if another scheduled episode ALREADY occupies that exact publish hour (`YYYY-MM-DDTHH:MM`).
 */

export function classifyAndBuildQaRejectionPayload(qa = {}, { artifactSha256 = null } = {}) {
  const issues = Array.isArray(qa?.issues) ? qa.issues.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const summary = String(qa?.summary_ar || '').trim();
  const blob = `${issues.join(' | ')} ${summary}`.toLowerCase();
  const verdict = String(qa?.verdict || '').toUpperCase();
  const isTechnical = verdict === 'QA_UNVERIFIED'
    && (qa?.qa_failure_kind === 'technical_provider_unavailable'
      || /503|429|unavailable|cooldown|timeout|busy|provider/i.test(blob));

  if (isTechnical) {
    return {
      is_technical_qa_failure: true,
      defect_category: 'technical_qa_unavailable',
      actionable_fix_instructions: 'إعادة تشغيل الفحص السمعي البصري فقط (QA_RECHECK_ONLY) على نفس الملف المصيّر دون إعادة رندر.',
      failed_checks: ['technical_vision_qa_unavailable'],
      artifact_sha256: artifactSha256 || qa?.artifact_sha256 || null,
      unresolvable_policy: false,
    };
  }

  let defectCategory = 'visual_render';
  let ownerRoute = 'studio_rerender';
  let unresolvablePolicy = false;
  const failedChecks = [];

  if (verdict === 'RELIGIOUS_REVIEW_REQUIRED' || /policy_religious_modesty_guard|policy_quran_tts_forbidden|حشمة|شرع|قرآن|آية|حديث|تلاوة غير|موسيقى/i.test(blob)) {
    defectCategory = 'policy_compliance';
    ownerRoute = 'editorial_policy_rework_agt11';
    failedChecks.push('policy_compliance');
    if (/policy_quran_tts_forbidden|تلاوة غير معتمدة|غير قابل للإصلاح|unresolvable/i.test(blob)) {
      unresolvablePolicy = true;
      failedChecks.push('unresolvable_policy_violation');
    }
  } else if (/عنوان|ميتاداتا|وصف|title|metadata|duplicate_title|مكرر/i.test(blob)) {
    defectCategory = 'title_metadata';
    ownerRoute = 'agt08_title_rework';
    failedChecks.push('title_metadata');
  } else if (/سكربت|نص|هوك|لهجة|تحرير|script|hook|editorial|رواية/i.test(blob)) {
    defectCategory = 'script_editorial';
    ownerRoute = 'agt04_script_rework';
    failedChecks.push('script_editorial');
  } else if (qa?.pronunciation_ok === false || qa?.lip_sync_ok === false || /صوت|توقيت|مدة|نطق|تزامن|audio|timing|duration|lufs|silence/i.test(blob)) {
    defectCategory = 'audio_timing';
    ownerRoute = 'studio_audio_timing_fix';
    if (qa?.pronunciation_ok === false) failedChecks.push('pronunciation_ok');
    if (qa?.lip_sync_ok === false) failedChecks.push('lip_sync_ok');
    failedChecks.push('audio_timing');
  } else {
    defectCategory = 'visual_render';
    ownerRoute = 'studio_visual_rerender';
    if (qa?.captions_ok === false) failedChecks.push('captions_ok');
    failedChecks.push('visual_render');
  }

  for (const iss of issues.slice(0, 6)) {
    const normCode = iss.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 48);
    if (normCode) failedChecks.push(normCode);
  }
  const uniqueChecks = [...new Set(failedChecks)].sort();

  const fixByCategory = {
    visual_render: `تطبيق توجيهات إصلاح بصرية وإعادة الرندر (تباين النص العربي، الهوامش الآمنة، وتنوع المشاهد): ${issues.slice(0, 3).join('؛ ') || summary}`,
    audio_timing: `ضبط التوقيت الصوتي والمدد الزمنية والنطق وإعادة الرندر: ${issues.slice(0, 3).join('؛ ') || summary}`,
    script_editorial: `إحالة السكربت إلى AGT-04 لإعادة الصياغة التحريرية ثم الاعتماد وإعادة الرندر: ${issues.slice(0, 3).join('؛ ') || summary}`,
    title_metadata: `إحالة العنوان والميتاداتا إلى AGT-08 للتعديل وإعادة الاعتماد ثم الرندر: ${issues.slice(0, 3).join('؛ ') || summary}`,
    policy_compliance: `تعديل تحريري إلزامي للضوابط الشرعية/الحشمة مع توقيع AGT-11 قبل إعادة الرندر: ${issues.slice(0, 3).join('؛ ') || summary}`,
  };

  return {
    is_technical_qa_failure: false,
    defect_category: defectCategory,
    owner_route: ownerRoute,
    actionable_fix_instructions: fixByCategory[defectCategory],
    failed_checks: uniqueChecks,
    artifact_sha256: artifactSha256 || qa?.artifact_sha256 || null,
    unresolvable_policy: unresolvablePolicy,
  };
}

/**
 * OMEGA 12 Religious Modesty Guard (`POLICY_RELIGIOUS_MODESTY_GUARD`) for `tamanina_space` ONLY:
 * Allows normal cinematic scenes (men, people, silhouettes, birds, animals, nature),
 * and blocks ONLY immodest imagery or uncovered women/girls showing hair before approval or rendering.
 */
