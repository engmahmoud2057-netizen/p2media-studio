/**
 * Pure projection: the latest editorial note on each employee, in plain Arabic.
 * Transient provider faults are infrastructure events, not an employee's weakness, so they are skipped.
 */
const TECHNICAL = /STUDIO_STEP_INTERRUPTED|TIMEOUT|UNAVAILABLE|UNKNOWN_OUTCOME|PROVIDER|NETWORK|QUOTA|HTTP_\d/i;
const PATTERNS = {
  fictional_story_realistic_tag_conflict: 'وصف قصة خيالية على أنها حقيقية.',
  ai_cliche_phrase: 'عبارات مكررة بطابع آلي.',
  caption_spoken_mismatch: 'الترجمة المكتوبة تختلف عن الصوت.',
  sharia_redline_fiction_conflict: 'خلط بين القصة الخيالية ونص شرعي.',
};
const REJECTIONS = [
  [/AYAH|VERSE|RECITATION|REFERENCE/i, 'خطأ في توثيق الآية أو المصدر.'],
  [/DUPLICATE|REPETITION|ALREADY/i, 'الفكرة مكررة من حلقة سابقة.'],
  [/AGT07|REVISION|HOLD/i, 'المراجعة طلبت تعديل المسودة.'],
  [/YPP|ORIGINALITY/i, 'المحتوى يحتاج أصالة أوضح لشروط الأرباح.'],
];
const MAX_NOTE = 140;

export function describeLesson(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (!text.startsWith('{')) {
    if (TECHNICAL.test(text) || /\b(AIza|sk-|ghp_)/.test(text)) return null;
    return text.length > MAX_NOTE ? `${text.slice(0, MAX_NOTE - 1).trim()}…` : text;
  }
  let lesson;
  try { lesson = JSON.parse(text); } catch { return null; }
  if (PATTERNS[lesson?.pattern_key]) return PATTERNS[lesson.pattern_key];
  const code = String(lesson?.rejection_code || '');
  if (!code || TECHNICAL.test(code)) return null;
  return REJECTIONS.find(([re]) => re.test(code))?.[1] || null;
}

/**
 * `rows` must be newest first. `kind` is `fix` for a recorded rejection or verified mistake and
 * `lesson` for free text, which may just as well describe something that worked.
 */
export function latestEditorialNotes(rows = []) {
  const notes = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.employee_id || '');
    if (!id || notes[id]) continue;
    const text = describeLesson(row.lesson_ar);
    const kind = String(row.lesson_ar).trim().startsWith('{') ? 'fix' : 'lesson';
    if (text) notes[id] = { text, kind, date: String(row.created_at || '').slice(0, 10) };
  }
  return notes;
}

// The same windows the Council briefs use: an older review no longer reaches the meeting.
const PLAN = [
  { source: 'khalid_channel_retro_audit', days: 10, key: 'pacing_and_hook_diagnosis_ar', label: 'المشكلة', owner: 'خالد' },
  { source: 'salma_channel_self_audit', days: 14, key: 'stop_doing_immediately_ar', label: 'نوقف', owner: 'سلمى' },
  { source: 'salma_channel_self_audit', days: 14, key: 'recommended_next_experiment_ar', label: 'نجرّب', owner: 'سلمى' },
  { source: 'khalid_channel_retro_audit', days: 10, key: 'bold_challenge_for_next_council_ar', label: 'تحدي المجلس', owner: 'خالد' },
];

/**
 * The team's own written plan, taken verbatim from its latest reviews. `latest` maps source to its newest row.
 * `clean` is the caller's secret-filtering text sanitiser.
 */
export function buildTeamPlan(latest = {}, nowMs = Date.now(), clean = (text) => String(text || '').trim()) {
  const items = [];
  let date = '';
  for (const { source, days, key, label, owner } of PLAN) {
    const row = latest[source];
    if (!row || !(nowMs - Date.parse(row.created_at) <= days * 86400000)) continue;
    let payload;
    try { payload = JSON.parse(row.payload_json); } catch { continue; }
    const text = clean(payload?.[key]);
    if (!text) continue;
    items.push({ label, owner, text });
    const day = String(row.created_at).slice(0, 10);
    if (day > date) date = day;
  }
  return items.length ? { date, items } : null;
}
