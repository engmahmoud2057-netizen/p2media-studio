/**
 * OMEGA 12.0 — Verifiable Continuous Learning Loop ($0.00, 0 LLM calls)
 * =====================================================================
 * Converts real editorial, Sharia/packaging, cliché, and AV caption defects
 * into structured lessons inside `employee_individual_memory`, then measures
 * on subsequent FIRST drafts (prior to reviewer edits) whether each defect
 * actually stopped recurring (`VERIFIED_NON_RECURRENCE` vs `RECURRED`).
 *
 * Strictly zero fabrication: when no observations exist yet, returns
 * `status: 'PENDING_OBSERVATIONS'` and `non_recurrence_rate_pct: null`.
 */

const CLICHE_RULES = [
  'إزيك يا صديقي',
  'ازيك يا صديقي',
  'إزيك يا صاحبي',
  'ازيك يا صاحبي',
  'أهلاً بكم في فيديو جديد',
  'اهلا بكم في فيديو جديد',
  'لو عجبك الفيديو اشترك وفعل الجرس',
  'في عالمنا اليوم',
  'في عالم مليء بـ',
  'معلم روحاني',
];

const REALISTIC_TAG_CLAIM_RE = /(?:قصص\s+واقعي[ةه]\s+مؤثر[ةه]|#?قصص_من_الواقع|حدث\s+بالفعل|قصة\s+حقيقية\s+مؤثرة|قصه\s+حقيقيه)/i;
const FICTION_DISCLOSURE_RE = /(?:قصة\s+خيالية|قصه\s+خياليه|خيالية\s+توضيحية|شخصيات\s+خيالية|رمزية)/i;

let _learningTableEnsured = false;

export async function ensureLearningVerificationTables(db) {
  if (!db || typeof db.prepare !== 'function') return false;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS omega_learning_observations (
        id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        employee_id TEXT NOT NULL,
        pattern_key TEXT NOT NULL,
        lesson_memory_id TEXT,
        observed_date TEXT NOT NULL,
        draft_source_id TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('VERIFIED_NON_RECURRENCE', 'RECURRED', 'NOT_APPLICABLE')),
        detail_json TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(channel_id, draft_source_id, pattern_key)
      )
    `).run();
    _learningTableEnsured = true;
    return true;
  } catch {
    return false;
  }
}

export function resetLearningTableCacheForTests() {
  _learningTableEnsured = false;
}

function isEditDistanceOneArabic(a, b) {
  if (!a || !b || a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diffs = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) diffs += 1;
      if (diffs > 1) return false;
    }
    return diffs === 1;
  }
  const [shortW, longW] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shortW.length && j < longW.length) {
    if (shortW[i] === longW[j]) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

function cleanArabicStem(tok) {
  return String(tok || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
}

export function detectNearWordSubtitleTypos(scenes = []) {
  const findings = [];
  if (!Array.isArray(scenes)) return findings;
  for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
    const s = scenes[sIdx];
    if (!s || typeof s !== 'object' || s.is_quran_recitation) continue;
    const sub = String(s.on_screen_subtitle_ar || '').trim();
    const spk = String(s.voiceover || '').trim();
    if (!sub || !spk || sub === spk) continue;
    const subTokens = sub.split(/\s+/).map(cleanArabicStem).filter(Boolean);
    const spkTokens = spk.split(/\s+/).map(cleanArabicStem).filter(Boolean);
    const spkSet = new Set(spkTokens);
    for (let i = 0; i < subTokens.length; i += 1) {
      const w = subTokens[i];
      if (w.length < 3 || spkSet.has(w) || !/[\u0621-\u064A]/.test(w)) continue;
      for (let j = 0; j < spkTokens.length; j += 1) {
        const sw = spkTokens[j];
        if (sw.length < 3 || !isEditDistanceOneArabic(w, sw)) continue;
        const prevMatch = i > 0 && j > 0 && subTokens[i - 1] === spkTokens[j - 1];
        const nextMatch = i + 1 < subTokens.length && j + 1 < spkTokens.length && subTokens[i + 1] === spkTokens[j + 1];
        const samePos = subTokens.length === spkTokens.length && i === j;
        if (prevMatch || nextMatch || samePos) {
          findings.push({ scene_index: sIdx, subtitle_word: w, spoken_word: sw });
          break;
        }
      }
    }
  }
  return findings;
}

async function insertStructuredLesson(db, {
  channelId,
  employeeId,
  lessonDate,
  patternKey,
  lessonAr,
  evidenceSource,
}) {
  const id = `vlearn:${channelId}:${lessonDate}:${employeeId}:${patternKey}`;
  const nowIso = new Date().toISOString();
  const payload = JSON.stringify({
    pattern_key: patternKey,
    rule_ar: lessonAr,
    source: evidenceSource,
  });
  const res = await db.prepare(
    `INSERT OR IGNORE INTO employee_individual_memory
       (id, channel_id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(id, channelId, employeeId, lessonDate, payload, evidenceSource, nowIso).run().catch(() => null);
  return res?.success && Number(res?.meta?.changes || 0) === 1 ? id : null;
}

/**
 * Deterministically extracts structured lessons from completed workday specialist outputs
 * (`AGT-07` packaging/tag conflict, `AGT-14` cliché critique, `AGT-01/07` Sharia fiction veto)
 * and persists them idempotently into `employee_individual_memory`.
 */
export async function extractStructuredWorkdayLessons(db, {
  channelId = 'tamanina_space',
  workdayDate,
  workdayId,
  history = [],
  qaReport = null,
  episodeId = null,
} = {}) {
  if (!db || !workdayDate) return { ok: false, inserted: [], skipped: 'MISSING_INPUT' };
  const inserted = [];
  const entries = Array.isArray(history) ? history : [];

  for (const entry of entries) {
    const role = String(entry?.job?.owner_role_id || entry?.artifact?.employee_id || '').trim();
    const txt = String(entry?.artifact?.text_ar || '');
    if (!txt) continue;

    if ((role === 'AGT-07' || role === 'AGT-11') && REALISTIC_TAG_CLAIM_RE.test(txt) && /(?:يتعارض|تعارض|تضليل|misleading|إفصاح|خيالي)/i.test(txt)) {
      const id = await insertStructuredLesson(db, {
        channelId,
        employeeId: 'AGT-08',
        lessonDate: workdayDate,
        patternKey: 'fictional_story_realistic_tag_conflict',
        lessonAr: 'ممنوع وضع وسوم «قصص واقعية مؤثرة» أو «#قصص_من_الواقع» أو ادعاء «حدث بالفعل» مع أي قصة خيالية؛ ضع إفصاح «قصة خيالية توضيحية» في الوصف والتعليق المثبت.',
        evidenceSource: `workday:${workdayId || workdayDate}:${role}`,
      });
      if (id) inserted.push(id);
      const idWriter = await insertStructuredLesson(db, {
        channelId,
        employeeId: 'AGT-04',
        lessonDate: workdayDate,
        patternKey: 'fictional_story_realistic_tag_conflict',
        lessonAr: 'في القصص الخيالية التوضيحية: حافظ على الإفصاح الصريح وتجنب تماماً أي عنوان أو وسم يوحي بأنها واقعة حقيقية.',
        evidenceSource: `workday:${workdayId || workdayDate}:${role}`,
      });
      if (idWriter) inserted.push(idWriter);
    }

    if (role === 'AGT-14' && (/(?:كليشيه|مستهلك|بديل مصري|استبدال|ذكا[ءئ]\s+اصطناعي)/i.test(txt))) {
      const matchedCliches = CLICHE_RULES.filter((c) => txt.includes(c));
      const detail = matchedCliches.length ? ` مثل: ${matchedCliches.join('، ')}` : '';
      const id = await insertStructuredLesson(db, {
        channelId,
        employeeId: 'AGT-04',
        lessonDate: workdayDate,
        patternKey: 'ai_cliche_phrase',
        lessonAr: `تجنّب الافتتاحيات والجمل المستهلكة للذكاء الاصطناعي من أول مسودة${detail}؛ ابدأ بموقف إنساني مصري محدد.`,
        evidenceSource: `workday:${workdayId || workdayDate}:AGT-14`,
      });
      if (id) inserted.push(id);
    }

    if ((role === 'AGT-01' || role === 'AGT-07') && /(?:REJECT_IDEA|مخالفة\s+شرعية|مرفوض\s+شرع)/i.test(txt)) {
      const id = await insertStructuredLesson(db, {
        channelId,
        employeeId: 'AGT-13',
        lessonDate: workdayDate,
        patternKey: 'sharia_redline_fiction_conflict',
        lessonAr: 'ممنوع اقتراح حوارات خيالية تقحم الأنبياء أو المقدسات في أعمال خيالية غير موثقة؛ التزم بالقصص الإنسانية والتأملات الملتزمة بالضوابط الشرعية.',
        evidenceSource: `workday:${workdayId || workdayDate}:${role}`,
      });
      if (id) inserted.push(id);
    }
  }

  if (qaReport && typeof qaReport === 'object') {
    const issuesBlob = (Array.isArray(qaReport.issues) ? qaReport.issues : []).join(' | ');
    if (/(?:خطأ إملائي|الترجمة النصية|ظهر النص|subtitle|caption|typo)/i.test(issuesBlob)) {
      const id = await insertStructuredLesson(db, {
        channelId,
        employeeId: 'AGT-04',
        lessonDate: workdayDate,
        patternKey: 'caption_spoken_mismatch',
        lessonAr: 'اجعل حقل `on_screen_subtitle_ar` مطابقاً حرفياً لـ `voiceover` بلا فروق حرفية أو أخطاء إملائية لتفادي رفض Vision QA.',
        evidenceSource: `qa:${episodeId || workdayDate}`,
      });
      if (id) inserted.push(id);
    }
  }

  return { ok: true, inserted, count: inserted.length };
}

/**
 * Evaluates a brand-new FIRST draft (before any reviewer or self-heal mutation) against
 * previously recorded structured lessons from earlier dates (`lesson_date < draftDate`).
 */
export async function verifyFirstDraftLessonCompliance(db, {
  channelId = 'tamanina_space',
  draftDate,
  draftSourceId,
  draftEpisode = null,
  draftTextAr = '',
  tagsTextAr = '',
} = {}) {
  if (!db || !draftDate || !draftSourceId) return { ok: false, observations: [] };
  await ensureLearningVerificationTables(db);

  const memRows = await db.prepare(
    `SELECT id, employee_id, lesson_date, lesson_ar
       FROM employee_individual_memory
      WHERE channel_id = ?
        AND id LIKE 'vlearn:%'
        AND lesson_date < ?
      ORDER BY created_at DESC LIMIT 20`
  ).bind(channelId, draftDate).all().catch(() => ({ results: [] }));

  const activeByPattern = new Map();
  for (const row of (memRows?.results || [])) {
    let parsed = null;
    try { parsed = JSON.parse(row.lesson_ar); } catch { continue; }
    if (!parsed?.pattern_key || activeByPattern.has(parsed.pattern_key)) continue;
    activeByPattern.set(parsed.pattern_key, row);
  }
  if (activeByPattern.size === 0) {
    return { ok: true, observations: [], status: 'NO_PRIOR_STRUCTURED_LESSONS' };
  }

  const ep = draftEpisode || {};
  const scenesText = Array.isArray(ep?.script?.scenes)
    ? ep.script.scenes.map((s) => `${s?.voiceover || ''} ${s?.on_screen_title_ar || ''} ${s?.on_screen_subtitle_ar || ''}`).join(' ')
    : '';
  const combinedText = `${ep.title_ar || ''} ${ep.hook_ar || ''} ${ep.description_ar || ''} ${ep.pinned_comment_ar || ''} ${draftTextAr} ${scenesText}`.trim();
  const combinedMeta = `${ep.title_ar || ''} ${ep.description_ar || ''} ${ep.pinned_comment_ar || ''} ${tagsTextAr}`.trim();
  const nowIso = new Date().toISOString();
  const observations = [];

  for (const [patternKey, lessonRow] of activeByPattern.entries()) {
    let outcome = 'NOT_APPLICABLE';
    let detail = {};

    if (patternKey === 'fictional_story_realistic_tag_conflict') {
      const hasFiction = FICTION_DISCLOSURE_RE.test(combinedText);
      const hasRealisticClaim = REALISTIC_TAG_CLAIM_RE.test(combinedMeta);
      if (hasRealisticClaim) {
        outcome = 'RECURRED';
        detail = { matched_realistic_tag_claim: true, has_fiction_disclosure: hasFiction };
      } else if (hasFiction || combinedMeta.length > 0) {
        outcome = 'VERIFIED_NON_RECURRENCE';
        detail = { has_fiction_disclosure: hasFiction };
      }
    } else if (patternKey === 'ai_cliche_phrase') {
      const hits = CLICHE_RULES.filter((c) => combinedText.includes(c));
      if (combinedText.length > 0) {
        outcome = hits.length > 0 ? 'RECURRED' : 'VERIFIED_NON_RECURRENCE';
        detail = { matched_cliches: hits };
      }
    } else if (patternKey === 'caption_spoken_mismatch') {
      if (Array.isArray(ep?.script?.scenes) && ep.script.scenes.length > 0) {
        const typos = detectNearWordSubtitleTypos(ep.script.scenes);
        outcome = typos.length > 0 ? 'RECURRED' : 'VERIFIED_NON_RECURRENCE';
        detail = { typo_count: typos.length, sample: typos.slice(0, 3) };
      }
    }

    if (outcome === 'NOT_APPLICABLE') continue;
    const obsId = `lobs:${channelId}:${draftSourceId}:${patternKey}`.slice(0, 180);
    await db.prepare(
      `INSERT OR IGNORE INTO omega_learning_observations
         (id, channel_id, employee_id, pattern_key, lesson_memory_id, observed_date, draft_source_id, outcome, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      obsId,
      channelId,
      lessonRow.employee_id || 'AGT-04',
      patternKey,
      lessonRow.id,
      draftDate,
      draftSourceId,
      outcome,
      JSON.stringify(detail),
      nowIso,
    ).run().catch(() => null);

    observations.push({ pattern_key: patternKey, lesson_memory_id: lessonRow.id, outcome, detail });
  }

  return { ok: true, observations };
}

/**
 * Returns a strictly honest, D1-measured continuous-learning scorecard for Tarek's 23:00 report.
 */
export async function getVerifiedLearningScorecard(db, {
  channelId = 'tamanina_space',
  lookbackDays = 14,
} = {}) {
  if (!db || typeof db.prepare !== 'function') {
    return { status: 'UNAVAILABLE', total_observations: 0, verified_non_recurrence_count: 0, recurred_count: 0, non_recurrence_rate_pct: null, by_pattern: [], active_structured_lessons: 0 };
  }
  await ensureLearningVerificationTables(db);
  const cutoffDate = new Date(Date.now() - Math.max(1, lookbackDays) * 86400000).toISOString().slice(0, 10);

  const [obsRes, activeLessonsRow] = await Promise.all([
    db.prepare(
      `SELECT pattern_key, outcome, COUNT(*) AS cnt
         FROM omega_learning_observations
        WHERE channel_id = ? AND observed_date >= ?
          AND outcome IN ('VERIFIED_NON_RECURRENCE', 'RECURRED')
        GROUP BY pattern_key, outcome`
    ).bind(channelId, cutoffDate).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM employee_individual_memory
        WHERE channel_id = ? AND id LIKE 'vlearn:%'`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
  ]);

  const byPatternMap = new Map();
  let totalClean = 0;
  let totalRecurred = 0;
  for (const r of (obsRes?.results || [])) {
    const key = r.pattern_key;
    if (!byPatternMap.has(key)) byPatternMap.set(key, { pattern_key: key, verified_non_recurrence_count: 0, recurred_count: 0 });
    const slot = byPatternMap.get(key);
    const n = Number(r.cnt || 0);
    if (r.outcome === 'VERIFIED_NON_RECURRENCE') {
      slot.verified_non_recurrence_count += n;
      totalClean += n;
    } else if (r.outcome === 'RECURRED') {
      slot.recurred_count += n;
      totalRecurred += n;
    }
  }
  const totalObs = totalClean + totalRecurred;
  const activeLessons = Number(activeLessonsRow?.cnt || 0);

  return {
    status: totalObs > 0 ? 'MEASURED' : 'PENDING_OBSERVATIONS',
    lookback_days: lookbackDays,
    active_structured_lessons: activeLessons,
    total_observations: totalObs,
    verified_non_recurrence_count: totalClean,
    recurred_count: totalRecurred,
    non_recurrence_rate_pct: totalObs > 0 ? Number(((totalClean / totalObs) * 100).toFixed(1)) : null,
    by_pattern: [...byPatternMap.values()],
  };
}
