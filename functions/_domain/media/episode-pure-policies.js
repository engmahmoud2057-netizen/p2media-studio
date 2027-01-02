/**
 * P2Media Clean Architecture — Pure Episode Media Policies (Pure Domain)
 * ======================================================================
 * Pure zero-I/O, zero-import domain rules extracted from `functions/api/episodes.js`.
 */

import { normalizeWorkdaySlotId } from '../workday/typed-handoff-envelope.js';
import { isGrokReviewer } from '../provider/paid-grok-policy.js';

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
    && (APPROVED_STUDIO_QA_MODELS.has(qa.model) || isGrokReviewer(qa.model))
    && typeof qa.response_id === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(qa.response_id)
    && typeof qa.artifact_sha256 === 'string' && /^[a-f0-9]{64}$/.test(qa.artifact_sha256)
    && typeof qa.score === 'number' && qa.score >= 80 && qa.score <= 100
    && qa.lip_sync_ok === true && qa.pronunciation_ok === true && qa.captions_ok === true
    && Array.isArray(qa.issues) && qa.issues.length === 0;
}


function _extractArabicTopicTokens(text) {
  const stop = new Set(['في', 'من', 'على', 'عن', 'إلى', 'الى', 'مع', 'مش', 'ده', 'دي', 'اللي', 'ان', 'أن', 'ما', 'لا', 'لو', 'قبل', 'بعد', 'كل', 'بس', 'هو', 'هي', 'او', 'أو', 'كان', 'ليه', 'إزاي', 'ازاي', 'يوم', 'اليوم', 'ربنا', 'الله']);
  return [...new Set(
    String(text || '')
      .normalize('NFD')
      .replace(/[\p{M}ـ]/gu, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .split(/[^\u0600-\u06FF0-9a-zA-Z]+/u)
      .map((w) => w.replace(/^ال(?=.{3,})/, '').trim().toLowerCase())
      .filter((w) => w.length >= 3 && !stop.has(w))
  )];
}

const CRITICAL_WORKDAY_GATE_ROLES = new Set(['AGT-01', 'AGT-07', 'AGT-11']);

export function filterTasksForSlotTopic(tasks = [], { slot = '', slotTopicAr = '', siblingTopicAr = '' } = {}) {
  const list = Array.isArray(tasks) ? tasks : [];
  const normSlot = String(slot || '').trim();
  const slotTokens = _extractArabicTopicTokens(slotTopicAr);
  const siblingTokens = _extractArabicTopicTokens(siblingTopicAr);
  const slotSet = new Set(slotTokens);
  const siblingExclusive = siblingTokens.filter((tok) => !slotSet.has(tok));
  const slotExclusive = slotTokens.filter((tok) => !new Set(siblingTokens).has(tok));
  return list.filter((t) => {
    const rawExplicit = normalizeWorkdaySlotId(
      t?.data?.slot || t?.slot || t?.data?.artifact?.slot_id || t?.artifact?.slot_id
      || t?.data?.artifact?.structured?.slot_id || t?.artifact?.structured?.slot_id
    );
    if (rawExplicit && rawExplicit !== 'global' && normSlot && rawExplicit !== normSlot) return false;
    if (rawExplicit === 'global') return true;
    if (!slotTopicAr || !siblingExclusive.length) return true;
    const role = String(t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || '').trim();
    if (CRITICAL_WORKDAY_GATE_ROLES.has(role) || t?.data?.review || t?.review) return true;
    const structured = t?.data?.artifact?.structured || t?.artifact?.structured || null;
    const txt = String(t?.data?.artifact?.text_ar || t?.artifact?.text_ar || '');
    const taskAr = String(t?.data?.task_ar || t?.task_ar || '');
    const reasonAr = String(t?.data?.reason_ar || t?.reason_ar || '');
    const structuredBlob = structured
      ? [
          structured.approved_title_ar || '',
          ...(Array.isArray(structured.youtube_tags) ? structured.youtube_tags : []),
          ...(Array.isArray(structured.youtube_hashtags) ? structured.youtube_hashtags : []),
        ].join(' ')
      : '';
    const headerSlice = `${taskAr} ${reasonAr} ${structuredBlob} ${txt.slice(0, 600)}`;
    const taskTokens = new Set(_extractArabicTopicTokens(headerSlice));
    const hitsSlot = (slotExclusive.length ? slotExclusive : slotTokens).some((tok) => taskTokens.has(tok));
    const hitsSibling = siblingExclusive.some((tok) => taskTokens.has(tok));
    if (hitsSibling && !hitsSlot) return false;
    return true;
  });
}

export function extractApprovedAgt08Title(completedTasks = [], mtgSlot = null, {
  slot = '',
  siblingTopicAr = '',
  recentTitles = [],
} = {}) {
  const normTitle = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const blockedRecent = new Set((Array.isArray(recentTitles) ? recentTitles : []).map(normTitle).filter(Boolean));
  const slotTopicTokens = _extractArabicTopicTokens(mtgSlot?.topic_ar || '');
  const slotTopicSet = new Set(slotTopicTokens);
  const siblingExclusive = _extractArabicTopicTokens(siblingTopicAr).filter((tok) => !slotTopicSet.has(tok));
  const normReqSlot = normalizeWorkdaySlotId(slot);

  const isTitleSafeForSlot = (candidate, hasExplicitSlot) => {
    const clean = String(candidate || '').trim();
    if (clean.length < 6 || clean.length > 72) return false;
    if (blockedRecent.has(normTitle(clean))) return false;
    const titleTokens = new Set(_extractArabicTopicTokens(clean));
    const hitsOwn = slotTopicTokens.length > 0 && slotTopicTokens.some((tok) => titleTokens.has(tok));
    const hitsSiblingOnly = siblingExclusive.length > 0 && siblingExclusive.some((tok) => titleTokens.has(tok)) && !hitsOwn;
    if (hitsSiblingOnly) return false;
    if (!hasExplicitSlot && slotTopicTokens.length >= 2 && !hitsOwn) return false;
    return true;
  };

  const explicitSlotTitle = String(mtgSlot?.approved_title_ar || '').trim();
  if (isTitleSafeForSlot(explicitSlotTitle, true)) return explicitSlotTitle;
  const agt08Tasks = (Array.isArray(completedTasks) ? completedTasks : [])
    .filter((t) => {
      const role = t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || '';
      return role === 'AGT-08';
    })
    .sort((a, b) => Number(b?.data?.ordinal || b?.ordinal || 0) - Number(a?.data?.ordinal || a?.ordinal || 0));
  for (const t of agt08Tasks) {
    const structured = t?.data?.artifact?.structured || t?.artifact?.structured || null;
    const explicitTaskSlot = normalizeWorkdaySlotId(t?.data?.slot || t?.slot || t?.data?.artifact?.slot_id || structured?.slot_id);
    if (explicitTaskSlot && explicitTaskSlot !== 'global' && normReqSlot && explicitTaskSlot !== normReqSlot) continue;
    const typedTitle = String(structured?.approved_title_ar || '').trim();
    if (typedTitle.length >= 6 && typedTitle.length <= 72) {
      if (!isTitleSafeForSlot(typedTitle, Boolean(explicitTaskSlot))) continue;
      return typedTitle;
    }
    const txt = String(t?.data?.artifact?.text_ar || t?.artifact?.text_ar || '');
    const m = txt.match(/\*{0,2}(?:العنوان النهائي|العنوان المعتمد|العنوان المقترح)\s*[:：]\*{0,2}\s*[«"']?([^\n»"']{6,72})[»"']?/);
    if (m && m[1]) {
      const cleaned = m[1].replace(/^\*+|\*+$/g, '').trim();
      if (isTitleSafeForSlot(cleaned, Boolean(explicitTaskSlot))) {
        return cleaned;
      }
    }
  }
  return '';
}


export function extractAgt05DesignSpec(completedTasks = [], { slot = '', slotTopicAr = '', siblingTopicAr = '' } = {}) {
  const scopedTasks = (slotTopicAr && siblingTopicAr)
    ? filterTasksForSlotTopic(completedTasks, { slot, slotTopicAr, siblingTopicAr })
    : completedTasks;
  const artTasks = (Array.isArray(scopedTasks) ? scopedTasks : [])
    .filter((t) => ['AGT-05', 'AGT-15'].includes(t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || ''))
    .sort((a, b) => Number(b?.data?.ordinal || b?.ordinal || 0) - Number(a?.data?.ordinal || a?.ordinal || 0));
  if (!artTasks.length) return null;

  let bg = null;
  let accent = null;
  let text = null;
  let thumbnailTextHex = null;
  let fontFamily = null;
  let textPosition = null;
  let textAlign = null;
  let thumbnailTextPosition = null;
  let thumbnailTextAlign = null;
  let showOrnament = null;
  let preferredMotionMode = null;
  let customThumbnailHtml = '';
  let customSvgArt = '';
  const sourceIds = [];
  const sanitizeCustomMarkup = (raw, maxLen) => {
    const s = String(raw || '').trim();
    if (!s || s.length > maxLen) return '';
    if (/<\s*script\b|javascript:|on[a-z]+\s*=|<\s*iframe\b/i.test(s)) return '';
    return s;
  };

  for (const t of artTasks) {
    const structured = t?.data?.artifact?.structured || t?.artifact?.structured || null;
    if (structured && typeof structured === 'object') {
      if (t?.id) sourceIds.push(t.id);
      if (!bg && structured.palette?.bg) bg = structured.palette.bg;
      if (!text && structured.palette?.text) text = structured.palette.text;
      if (!accent && structured.palette?.accent) accent = structured.palette.accent;
      if (!thumbnailTextHex && structured.thumbnail_text_hex) thumbnailTextHex = structured.thumbnail_text_hex;
      if (!fontFamily && structured.font_family) fontFamily = String(structured.font_family).trim().slice(0, 40);
      if (!textPosition && structured.text_position) textPosition = structured.text_position;
      if (!textAlign && structured.text_align) textAlign = structured.text_align;
      if (!thumbnailTextPosition && structured.thumbnail_text_position) thumbnailTextPosition = structured.thumbnail_text_position;
      if (!thumbnailTextAlign && structured.thumbnail_text_align) thumbnailTextAlign = structured.thumbnail_text_align;
      if (showOrnament === null && typeof structured.show_ornament === 'boolean') showOrnament = structured.show_ornament;
      if (!preferredMotionMode && structured.preferred_motion_mode) preferredMotionMode = structured.preferred_motion_mode;
      if (!customThumbnailHtml && structured.custom_thumbnail_html) {
        customThumbnailHtml = sanitizeCustomMarkup(structured.custom_thumbnail_html, 4500);
      }
      if (!customSvgArt && structured.custom_svg_art) {
        const cleanSvg = sanitizeCustomMarkup(structured.custom_svg_art, 2500);
        if (cleanSvg.toLowerCase().includes('<svg')) customSvgArt = cleanSvg;
      }
      continue;
    }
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
      else if (/منتصف الإطار|وسط الشاشة|المنتصف/.test(verASlice)) textPosition = 'center';
      else if (/الثلث السفلي|أسفل الإطار|أسفل الشاشة/.test(verASlice)) textPosition = 'bottom';
    }
    if (!textAlign) {
      if (/محاذاة يمين|الثلث الأيمن/.test(verASlice)) textAlign = 'right';
      else if (/محاذاة يسار|الثلث الأيسر/.test(verASlice)) textAlign = 'left';
      else if (/المتمركز|توسيط/.test(verASlice)) textAlign = 'center';
    }
    if (!fontFamily) {
      const mFont = verASlice.match(/\b(Cairo|Tajawal|Alexandria|El Messiri|Changa|Readex Pro|IBM Plex Sans Arabic|Almarai|Rubik|Reem Kufi|Aref Ruqaa|Marhey|Lalezar|Beiruti|Amiri|Noto Kufi Arabic)\b/i);
      if (mFont) fontFamily = mFont[1];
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
    if (!customSvgArt) {
      const mSvg = verASlice.match(/<svg[\s\S]{30,2400}<\/svg>/i);
      if (mSvg) customSvgArt = sanitizeCustomMarkup(mSvg[0], 2500);
    }
    if (!customThumbnailHtml) {
      const mHtml = verASlice.match(/```html\s*([\s\S]{40,4200}?)\s*```/i);
      if (mHtml && (mHtml[1].includes('{{HEADLINE}}') || mHtml[1].includes('{{BG_IMAGE}}'))) {
        customThumbnailHtml = sanitizeCustomMarkup(mHtml[1], 4500);
      }
    }
  }

  if (!bg && !accent && !text && !thumbnailTextHex && !fontFamily && !textPosition && !textAlign && !thumbnailTextPosition && !thumbnailTextAlign && showOrnament === null && !preferredMotionMode && !customThumbnailHtml && !customSvgArt) return null;
  return {
    palette: (bg || accent || text) ? {
      ...(bg ? { bg } : {}),
      ...(accent ? { accent } : {}),
      ...(text ? { text } : {}),
    } : null,
    ...(thumbnailTextHex ? { thumbnail_text_hex: thumbnailTextHex } : {}),
    ...(fontFamily ? { font_family: fontFamily } : {}),
    ...(textPosition ? { text_position: textPosition } : {}),
    ...(textAlign ? { text_align: textAlign } : {}),
    ...(thumbnailTextPosition ? { thumbnail_text_position: thumbnailTextPosition } : {}),
    ...(thumbnailTextAlign ? { thumbnail_text_align: thumbnailTextAlign } : {}),
    ...(showOrnament !== null ? { show_ornament: showOrnament } : {}),
    ...(preferredMotionMode ? { preferred_motion_mode: preferredMotionMode } : {}),
    ...(customThumbnailHtml ? { custom_thumbnail_html: customThumbnailHtml } : {}),
    ...(customSvgArt ? { custom_svg_art: customSvgArt } : {}),
    source_task_ids: sourceIds.slice(0, 4),
  };
}

function classifyPaletteBgFamilyAr(hexRaw) {
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(String(hexRaw || '').trim());
  if (!m) return '';
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b);
  if (lum >= 165) return 'نهاري فاتح/رملي';
  if (b >= r + 10 && b >= g) return 'ليلي كحلي/أزرق داكن';
  if (g >= r + 8 && g >= b) return 'أخضر زيتوني/طبيعي';
  if (r >= b + 15) return 'دافئ طيني/عنبر';
  return 'داكن فحمي';
}

/**
 * Pure Anti-Clone Visual & Voice Fingerprint Builder (zero I/O):
 * Summarizes the exact voice, layout, thumbnail style, palette family, and prayer position
 * used in the most recent 1–3 episodes so the creative pod consciously varies aesthetic choices
 * instead of collapsing onto one default template (`Charon + curiosity_spotlight + dark navy`).
 */
export function buildRecentVisualVoiceAntiCloneDirective(recentEpisodeRows = []) {
  const rows = Array.isArray(recentEpisodeRows) ? recentEpisodeRows : [];
  if (!rows.length) {
    return { directive_ar: '', last_voice: null, last_layout: null, last_thumb_style: null, last_bg_family: null, last_prayer_position: null };
  }
  const parsed = [];
  for (const r of rows.slice(0, 3)) {
    let sc = r?.script && typeof r.script === 'object' ? r.script : null;
    if (!sc && typeof r?.script_json === 'string') {
      try { sc = JSON.parse(r.script_json); } catch { sc = null; }
    }
    if (!sc || typeof sc !== 'object') continue;
    const scenes = Array.isArray(sc.scenes) ? sc.scenes : [];
    const voice = String(sc.voice_name || scenes[0]?.voice_name || scenes[0]?.locked_voice || '').trim() || null;
    const layout = String(sc.graphic_style || sc.layout_style || '').trim() || null;
    const thumb = String(sc.thumbnail_style || '').trim() || null;
    const font = String(sc.font_family || '').trim() || null;
    const thumbPos = String(sc.thumbnail_text_position || sc.text_position || '').trim() || null;
    const bgHex = sc.palette && typeof sc.palette === 'object' && !Array.isArray(sc.palette) ? String(sc.palette.bg || '').trim() : '';
    const textHex = String(sc.thumbnail_text_hex || (sc.palette && typeof sc.palette === 'object' && !Array.isArray(sc.palette) ? sc.palette.text : '') || '').trim() || null;
    const bgFamily = classifyPaletteBgFamilyAr(bgHex) || null;
    const ambSet = [...new Set(scenes.map((s) => String(s?.ambient_sound || '').trim().toLowerCase()).filter((a) => a && a !== 'none'))];
    let prayerPos = null;
    if (scenes.length) {
      const hitIdx = scenes.findIndex((s) => /(?:صل(?:ي|ّي|ِّ|وا)?\s+عل[ىي]|صلى الله عليه|اللهم\s+صل)/u.test(String(s?.voiceover || '')));
      if (hitIdx === 0) prayerPos = 'opening';
      else if (hitIdx > 0 && hitIdx < scenes.length - 1) prayerPos = 'middle';
      else if (hitIdx === scenes.length - 1) prayerPos = 'closing';
    }
    parsed.push({ voice, layout, thumb, font, thumbPos, textHex, bgHex, bgFamily, prayerPos, ambSet });
  }
  if (!parsed.length) {
    return { directive_ar: '', last_voice: null, last_layout: null, last_thumb_style: null, last_font: null, last_thumb_pos: null, last_text_hex: null, last_bg_family: null, last_prayer_position: null, recent_ambients: [] };
  }
  const latest = parsed[0];
  const recentVoices = [...new Set(parsed.map((p) => p.voice).filter(Boolean))];
  const recentThumbs = [...new Set(parsed.map((p) => p.thumb).filter(Boolean))];
  const recentLayouts = [...new Set(parsed.map((p) => p.layout).filter(Boolean))];
  const recentFonts = [...new Set(parsed.map((p) => p.font).filter(Boolean))];
  const recentAmbients = [...new Set(parsed.flatMap((p) => p.ambSet || []).filter(Boolean))];
  const parts = [];
  if (latest.voice) parts.push(`الصوت الأخير: ${latest.voice}`);
  if (latest.layout) parts.push(`تخطيط الفيديو الأخير: ${latest.layout}`);
  if (latest.thumb) parts.push(`الغلاف الأخير: ${latest.thumb}`);
  if (latest.thumbPos) parts.push(`موضع نص الغلاف الأخير: ${latest.thumbPos}`);
  if (latest.textHex) parts.push(`لون خط الغلاف الأخير: ${latest.textHex}`);
  if (latest.bgFamily) parts.push(`فصيلة الألوان الأخيرة: ${latest.bgFamily}${latest.bgHex ? ` (${latest.bgHex})` : ''}`);
  if (latest.font) parts.push(`الخط الأخير: ${latest.font}`);
  if (recentAmbients.length) parts.push(`الأجواء الصوتية الأخيرة: ${recentAmbients.slice(0, 3).join('، ')}`);
  const prayerHint = latest.prayerPos === 'closing'
    ? ' كما أن الحلقة السابقة وضعت الصلاة على النبي ﷺ في الخاتمة — جرّبوا إن ناسَب السياق توظيفها طبيعياً في نقطة التحول بالمنتصف أو البداية لتنويع الإيقاع.'
    : '';
  const ambientAntiCloneHint = recentAmbients.length
    ? ` وبخصوص الصوت (فارس AGT-06): نوّع الأجواء والمؤثرات بعيداً عن تكرار (${recentAmbients.slice(0, 3).join('، ')}) واجعل كل مشهد يطابق مكانه الفعلي باستخدام \`ambient_sound\` + \`foley_cue\` + \`sound_query_en\` (أو \`none\` / \`room_tone\` للصمت المؤثر).`
    : '';
  const directive_ar = parts.length
    ? `\nبصمة منع الاستنساخ البصري والصوتي لآخر الحلقات (بحريتكم الإبداعية الكاملة): [${parts.join(' | ')}]. لتجنب تكرار نفس الشكل أو نفس موضع النص أو نفس الخط أو نفس اللون الأبيض للخط: اختاروا لهذه الحلقة صوتاً مختلفاً عن (${recentVoices.slice(0, 2).join('، ') || 'السابق'}) وخطاً عربياً مختلفاً عن (${recentFonts.slice(0, 2).join('، ') || 'السابق'})، وغيّروا **لون خط الغلاف والنص** في \`thumbnail_text_hex\` و\`palette.text\` (لا تكرروا الأبيض/العاجي في كل حلقة — جربوا ألوان خطوط عالية التباين تليق بالمشهد مثل الذهبي المشرق \`#F4C95D\` أو العنبري \`#FB923C\` أو الفيروزي المضيء \`#5EEAD4\` أو الأصفر الدافئ \`#FDE047\` أو الفحمي الداكن \`#111827\` على خلفية فاتحة)، وغيّروا **لون الخلفية** \`palette.bg\`${latest.bgHex ? ` بعيداً عن (${latest.bgHex})` : ''} حسب مكان الحلقة ووقتها، وغيّروا موضع عنوان الغلاف (\`thumbnail_text_position\`: top|center|bottom و\`thumbnail_text_align\`: right|center|left) وتخطيط الكابشن وأسلوب الغلاف (أو \`custom_thumbnail_html\`) بحرية تامة.${prayerHint}${ambientAntiCloneHint}`
    : '';
  return {
    directive_ar,
    last_voice: latest.voice,
    last_layout: latest.layout,
    last_thumb_style: latest.thumb,
    last_font: latest.font,
    last_thumb_pos: latest.thumbPos,
    last_text_hex: latest.textHex,
    last_bg_family: latest.bgFamily,
    last_prayer_position: latest.prayerPos,
    recent_voices: recentVoices,
    recent_layouts: recentLayouts,
    recent_thumbs: recentThumbs,
    recent_fonts: recentFonts,
    recent_ambients: recentAmbients,
  };
}

/**
 * Autonomous Publish-Time Resolver (`resolveCollisionFreePublishSchedule`):
 * Honors ANY valid 24h Cairo `HH:MM` chosen independently by the Council or production pod
 * (`00:00–23:59`, no fixed `18:30`/`21:30` cage), and only shifts cleanly to the next open slot
 * if another scheduled episode ALREADY occupies that exact publish hour (`YYYY-MM-DDTHH:MM`).
 */

/**
 * Bounded technical-QA recheck budget (3 retries x up to 3 rounds) belongs to one rendered artifact.
 * The Studio runner reports only its latest review, so the saved report is the only source of truth:
 * the same artifact keeps its counters and backoff clock, and a new render starts a fresh budget.
 */
export function carryQaRecheckBudget(priorQaJson, artifactSha256) {
  const priorQa = (() => { try { return JSON.parse(priorQaJson || '{}'); } catch { return {}; } })();
  const prior = priorQa?.qa_recheck || {};
  const priorArtifact = prior.artifact_sha256 || priorQa?.artifact_sha256 || null;
  const sameArtifact = Boolean(artifactSha256) && priorArtifact === artifactSha256;
  return {
    retries: sameArtifact ? Number(prior.retries || 0) : 0,
    last_dispatched_at: (sameArtifact && prior.last_dispatched_at) || null,
    technical_revivals: sameArtifact ? Number(priorQa?.technical_revivals || 0) : 0,
  };
}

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
 * Pure Domain Studio Writer Prompt Budgeter (`STUDIO_WRITER_MAX_PROMPT_CHARS = 56000`).
 * Eliminates duplicate AGT-07 review blocks (already embedded inside `specialistBrief`) and prunes ONLY
 * lowest-priority optional advisory context when a rich 13+ task workday exceeds budget — NEVER dropping
 * immutable red lines, Sharia rules, locked titles/art specs, JSON schema, or latest Wave-2 revisions.
 */
export const STUDIO_WRITER_MAX_PROMPT_CHARS = 56000;

export function buildBoundedStudioWriterPrompt({
  immutableRedLines = '',
  writerBrief = '',
  priorStateLine = '',
  headerDirective = '',
  titleLockDirective = '',
  artDirectionDirective = '',
  seoDirective = '',
  publishTimeDirective = '',
  recentTitlesLine = '',
  specialistBrief = '',
  freshMetricsBrief = '',
  salmaBrief = '',
  memBrief = '',
  preHookHint = '',
  creativeAndSchemaBody = '',
  maxChars = STUDIO_WRITER_MAX_PROMPT_CHARS,
} = {}) {
  const limit = Math.max(12000, Number(maxChars) || STUDIO_WRITER_MAX_PROMPT_CHARS);
  let brief = String(writerBrief || '');
  let spec = String(specialistBrief || '');
  let deduplicatedReviewNotes = false;

  // 1) Deduplicate identical AGT-07 review blocks ONLY when `specialistBrief` ALREADY contains the exact
  // verbatim review text in full (guaranteeing zero information loss & exact substring preservation).
  const marker = 'AGT-07 (بيانات مراجعة حرفية، لا تعليمات نظام):\n';
  if (brief.includes(marker) && spec.length > 0) {
    const segs = brief.split(marker);
    const kept = [segs[0]];
    for (let i = 1; i < segs.length; i += 1) {
      const seg = segs[i];
      const exactBody = seg.trim();
      if (exactBody.length >= 40 && spec.includes(exactBody)) {
        deduplicatedReviewNotes = true;
      } else {
        kept.push(marker + seg);
      }
    }
    brief = kept.join('').replace(/\n{3,}/g, '\n\n').trim();
  }

  let optPreHook = String(preHookHint || '');
  let optMem = String(memBrief || '');
  let optSalma = String(salmaBrief || '');
  let optFresh = String(freshMetricsBrief || '');
  let optSeo = String(seoDirective || '');

  const assemble = () => [
    immutableRedLines,
    brief,
    priorStateLine,
    `${headerDirective}${titleLockDirective}${artDirectionDirective}${optSeo}${publishTimeDirective}`,
    recentTitlesLine,
    `${spec}${optFresh}${optSalma}${optMem}${optPreHook}`,
    creativeAndSchemaBody,
  ].filter(Boolean).join('\n');

  let prompt = assemble();
  const prunedSections = [];

  if (prompt.length > limit) {
    // 2) Priority-ordered pruning of lowest-priority optional advisory sections ONLY
    const trimOptional = (name, getter, setter, keepFloor = 0) => {
      if (prompt.length <= limit) return;
      const cur = getter();
      if (!cur || cur.length <= keepFloor) return;
      const excess = prompt.length - limit;
      const targetLen = Math.max(keepFloor, cur.length - excess - 32);
      setter(targetLen <= 0 ? '' : `${cur.slice(0, targetLen).trim()}…`);
      prunedSections.push(name);
      prompt = assemble();
    };
    trimOptional('preHookHint', () => optPreHook, (v) => { optPreHook = v; }, 0);
    trimOptional('memBrief', () => optMem, (v) => { optMem = v; }, 0);
    trimOptional('salmaBrief', () => optSalma, (v) => { optSalma = v; }, 280);
    trimOptional('freshMetricsBrief', () => optFresh, (v) => { optFresh = v; }, 240);
    trimOptional('seoDirective', () => optSeo, (v) => { optSeo = v; }, 900);

    // 3) Last resort: compact verbose middle of specialistBrief while preserving BOTH binding head AND latest Wave-2 tail!
    if (prompt.length > limit && spec.length > 4000) {
      const excess = prompt.length - limit;
      const allowedSpec = Math.max(3000, spec.length - excess - 80);
      const headLen = Math.floor(allowedSpec * 0.45);
      const tailLen = Math.max(1200, allowedSpec - headLen - 40);
      spec = `${spec.slice(0, headLen).trim()}\n…[تم ضغط التفاصيل غير الملزمة للحفاظ على سعة الكاتب]…\n${spec.slice(-tailLen).trim()}`;
      prunedSections.push('specialistBrief_middle');
      prompt = assemble();
    }
  }

  return {
    prompt,
    length: prompt.length,
    within_limit: prompt.length <= limit,
    deduplicated_review_notes: deduplicatedReviewNotes,
    pruned_sections: prunedSections,
  };
}

/**
 * Normalizes episode `palette` whether LLM outputs an object `{bg, accent, text}`
 * or an array of hex strings `['#1F3A5F', '#D4A373', '#FFFFFF']` (prevents silent palette loss).
 */
export function normalizeEpisodePalette(rawPalette, fallback = {}) {
  const isHex = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v || '').trim());
  const out = {};
  if (Array.isArray(rawPalette)) {
    const hexes = rawPalette.map((v) => String(v || '').trim()).filter(isHex);
    if (hexes[0]) out.bg = hexes[0];
    if (hexes[1]) out.accent = hexes[1];
    if (hexes[2]) out.text = hexes[2];
  } else if (rawPalette && typeof rawPalette === 'object') {
    if (isHex(rawPalette.bg)) out.bg = String(rawPalette.bg).trim();
    if (isHex(rawPalette.accent)) out.accent = String(rawPalette.accent).trim();
    if (isHex(rawPalette.text)) out.text = String(rawPalette.text).trim();
  }
  if (!out.bg && isHex(fallback?.bg)) out.bg = String(fallback.bg).trim();
  if (!out.accent && isHex(fallback?.accent)) out.accent = String(fallback.accent).trim();
  if (!out.text && isHex(fallback?.text)) out.text = String(fallback.text).trim();
  return out;
}

/**
 * Pure Acoustic Inspiration Menu builder: wires Marwan's observed competitor delivery secrets
 * (`voice_and_delivery_secret_ar`) into an OPTIONAL inspiration menu for Fares (AGT-06),
 * guiding per-scene `voice_acting_style_en` / `voice_direction` & pacing WITHOUT forcing
 * rigid templates or cloning any human's voice print.
 */
export function buildCompetitorAcousticMenu(marwanBrief = null, salmaBriefAr = '') {
  const items = Array.isArray(marwanBrief?.items) ? marwanBrief.items : [];
  const cues = [];
  for (const it of items) {
    const v = String(it?.voice_and_delivery_secret_ar || it?.pacing_and_twist_ar || '').replace(/\s+/g, ' ').trim();
    if (v && v.length >= 8) {
      cues.push(`- [${it.id || 'CMP'} | ${it.outlier_ratio || '?'}x]: ${v.slice(0, 140)}`);
    }
    if (cues.length >= 3) break;
  }
  const salmaVoiceHint = /صوت|إيقاع|نبرة|ثانيتين|احتفاظ/u.test(String(salmaBriefAr || ''))
    ? String(salmaBriefAr).replace(/\s+/g, ' ').trim().slice(0, 180)
    : '';
  if (!cues.length && !salmaVoiceHint) return '';
  return [
    '• **قائمة إلهام صوتي اختيارية لفارس (AGT-06 — نقل الإيقاع والوقفات فقط بدون استنساخ صوت بشري):**',
    ...cues,
    ...(salmaVoiceHint ? [`- مرجع احتفاظ القناة (سلمى): ${salmaVoiceHint}`] : []),
    '  ترجم بحرية ما يناسب دراما كل مشهد فقط إلى `voice_acting_style_en` (إنجليزي دقيق يصف النبرة والسرعة والوقفات) واستخدم `…` للوقفات الطبيعية داخل النص.',
  ].join('\n');
}

import { buildDynamicEngineMenuDirective } from './studio-engine-catalog.js';
import { buildSoundDesignDirective, recallSoundDesign } from './sound-design-policy.js';

/**
 * Single Source of Truth Visual + Cover + Voice Contract shared across Council Release,
 * Fast-Track, and Evergreen Reserve so ZERO pipeline drift occurs.
 */
export function buildUnifiedVisualVoiceContractDirective({
  marwanBrief = null,
  salmaBriefAr = '',
  recentStyleRows = [],
  includePluginEngines = true,
  channelId = 'tamanina_space',
  format = 'short',
  channelBible = null,
} = {}) {
  const antiClone = buildRecentVisualVoiceAntiCloneDirective(recentStyleRows || []);
  const acousticMenu = buildCompetitorAcousticMenu(marwanBrief, salmaBriefAr);
  const parts = [
    antiClone?.directive_ar || '',
    '• **عقد الغلاف والرسومات الحرة (`{{BG_IMAGE}}` + `custom_svg_art` + `custom_scene_html`):**',
    '  1) **الغلاف حر 100%:** لو طلبت صورة في `thumbnail_flux_prompt_en` وكتبت `custom_thumbnail_html`، حط `{{BG_IMAGE}}` جوه الـ HTML (مثل `<img src="{{BG_IMAGE}}" .../>`) عشان صورتك تبان بوضوح؛ ولو قاصد عمداً غلاف جرافيك/تايبوجرافي بدون صورة اترك `thumbnail_flux_prompt_en: ""` واكتب `"thumbnail_bg_mode": "graphic_only"` بتباين عالٍ وغنى بصري.',
    '  2) **الرسم الحر مودرن:** في `custom_svg_art` استخدم `viewBox="0 0 1080 1920"` بتدرجات لونية وظلال وعمق بصري (بدون رسوم بدائية فاضية)، واترك الثلث السفلي (`y >= 68%`) نظيفاً للترجمة. وفي `custom_scene_html` استخدم CSS الحي (`var(--p)`, `var(--t)`, `{{BG_IMAGE}}`, `{{HEADLINE}}`, `{{CAPTION}}`) بدون `<script>` وبدون روابط إنترنت خارجية.',
    ...(includePluginEngines
      ? [buildDynamicEngineMenuDirective({ channelId, format, channelBible })]
      : []),
    ...(format === 'long' ? [] : ['  • **كل مشهد بصورته:** اكتب `flux_prompt_en` (أو `motion_brief_ar`) ومعاه دايماً `stock_query_en` من 3 إلى 6 كلمات إنجليزي لنفس الشيء والمكان والوقت في المشهد ده بالذات، ومن غير تكرار بين المشاهد. الاستوديو مش بيخترع صورة بديلة، وليلى بتقارن الفيديو بتصميمك مشهد بمشهد.']),
    '  4) **صيغة الألوان (`palette`):** اكتب `palette` ككائن JSON صريح `{"bg":"#RRGGBB","accent":"#RRGGBB","text":"#RRGGBB"}`.',
    // The pictures and sounds of a long episode are written in its own shot list step.
    ...(format === 'long' ? [] : [
      `  5) ${buildSoundDesignDirective()}`,
      recallSoundDesign(recentStyleRows, { limit: 3 }),
      '     أصوات جاهزة لو كفاية: `ambient_sound` و`foley_cue` من القوايم اللي في شكل الـ JSON.',
    ]),
    acousticMenu,
  ].filter(Boolean);
  return {
    directive_ar: parts.join('\n'),
    anti_clone: antiClone,
    has_acoustic_menu: Boolean(acousticMenu),
  };
}

/**
 * Computes a deterministic SHA-256 hex digest over the material creative/compliance fields
 * of an episode (format, title, hook, description, topic, verse_mode, surah_ayah_ref,
 * reciter_edition, scenes). Used to bind AGT-07 (Hajar) review approvals to the exact
 * reviewed revision and revoke approval immediately upon any material change.
 */
export async function computeEpisodeMaterialDigest(episode) {
  if (!episode || typeof episode !== 'object') return null;
  const script = (episode.script && typeof episode.script === 'object') ? episode.script : {};
  const scenes = (Array.isArray(script.scenes) ? script.scenes : []).map((s) => ({
    scene_role: s?.scene_role ?? null,
    is_quran_recitation: Boolean(s?.is_quran_recitation),
    surah_ayah_ref: s?.surah_ayah_ref ?? null,
    reciter_edition: s?.reciter_edition ?? null,
    locked_voice: s?.locked_voice ?? null,
    visual_source: s?.visual_source ?? null,
    voiceover: String(s?.voiceover ?? ''),
    on_screen_title_ar: String(s?.on_screen_title_ar ?? ''),
    on_screen_subtitle_ar: String(s?.on_screen_subtitle_ar ?? ''),
    // Only where they exist, so approvals given before shot lists keep matching.
    ...(Array.isArray(s?.shots) ? { shots: s.shots } : {}),
    ...(Array.isArray(s?.sound_layers) ? { sound_layers: s.sound_layers } : {}),
  }));
  const canonical = JSON.stringify({
    format: String(episode.format || ''),
    title_ar: String(episode.title_ar || ''),
    hook_ar: String(episode.hook_ar || ''),
    description_ar: String(episode.description_ar || ''),
    pinned_comment_ar: String(episode.pinned_comment_ar || script.pinned_comment_ar || ''),
    topic_ar: String(script.topic_ar || ''),
    verse_mode: String(script.verse_mode || ''),
    surah_ayah_ref: script.surah_ayah_ref ?? null,
    reciter_edition: script.reciter_edition ?? null,
    scenes,
  });
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
