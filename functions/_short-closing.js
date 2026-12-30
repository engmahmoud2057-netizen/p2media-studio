// Apply only to drafts. A recitation must never become synthesized speech.
export const prayer = 'اللهم صلِّ وسلِّم على نبينا محمد.';

function normalizePrayerCheckText(raw) {
  return String(raw || '')
    .normalize('NFKC')
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670]/gu, '')
    .replace(/[أإآ]/gu, 'ا')
    .replace(/ة/gu, 'ه')
    .replace(/ى/gu, 'ي')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function containsProphetPrayer(text) {
  const norm = normalizePrayerCheckText(text);
  if (!norm) return false;
  return /(?:اللهم صل(?:ي)?(?: وسلم)?(?: وبارك)? علي (?:نبينا |سيدنا |حبيبنا )?محمد|(?:^|[\s،,.!:؛«"(])(?:ن?صل(?:ي|وا|يت)?|بالصلاه|الصلاه) علي (?:سيدنا )?(?:النبي|الحبيب|رسول الله|محمد)|صلي الله عليه وسلم|عليه الصلاه والسلام|عليه افضل الصلاه والسلام)/u.test(norm);
}

function endsWithPrayer(line) {
  return /اللهم صل(?: وسلم)? علي (?:نبينا |سيدنا )?محمد(?: وعلي اله وصحبه(?: اجمعين)?)?$/u.test(
    normalizePrayerCheckText(line).replace(/[\p{P}\s]+$/gu, ''));
}

export function finishDraft(script, format) {
  if (format !== 'short') return false;
  const last = script?.scenes?.at(-1);
  if (!last || typeof last !== 'object') throw Error('SHORT_SCENES_MISSING');
  const hasOrganicEmployeePrayer = Array.isArray(script?.scenes)
    && script.scenes.some((s) => s && typeof s === 'object' && !s.is_quran_recitation && containsProphetPrayer(s.voiceover || ''));
  if (hasOrganicEmployeePrayer) return false;
  const line = String(last.voiceover || '');
  if (last.is_quran_recitation || !line.trim()) {
    const donor = [...script.scenes].reverse().find((s) => s && typeof s === 'object' && !s.is_quran_recitation && (s.voice_name || s.locked_voice || s.voice_acting_style_en || s.dialect || s.character)) || {};
    const inheritedVoice = donor.voice_name || donor.locked_voice || script.voice_name || script.locked_voice || null;
    const inheritedStyle = donor.voice_acting_style_en || script.voice_acting_style_en || null;
    const inheritedDialect = donor.dialect || script.dialect || null;
    script.scenes.push({
      scene_role: 'closing',
      character_id: donor.character_id || 'tamanina_narrator',
      character: donor.character || 'الراوي',
      ...(inheritedVoice ? { locked_voice: inheritedVoice, voice_name: inheritedVoice } : {}),
      ...(inheritedStyle ? { voice_acting_style_en: inheritedStyle } : {}),
      ...(inheritedDialect ? { dialect: inheritedDialect } : {}),
      visual_source: 'motion_board',
      voiceover: prayer,
      on_screen_subtitle_ar: prayer,
    });
  } else {
    if (endsWithPrayer(line)) return false;
    last.voiceover = line + '\n' + prayer;
    last.on_screen_subtitle_ar = String(last.on_screen_subtitle_ar || line) + '\n' + prayer;
  }
  return true;
}
