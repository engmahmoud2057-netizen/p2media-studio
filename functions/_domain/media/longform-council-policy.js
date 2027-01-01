/**
 * P2Media Clean Architecture — Pure Mini Long-Form Council & Khalid Veto Policy (Zero-I/O)
 * ========================================================================================
 * Governs the isolated 2-stage Long-Form Documentary ideation & binding critique gate:
 *   Stage 1A: Kareem (AGT-01) + Marwan (AGT-02) + Salma (AGT-03) propose 3 distinct
 *             high-watch-hours documentary pitches (`5–10` min, `6–9` chapters).
 *   Stage 1B: Khalid (AGT-14) independently audits all 3 pitches for stretched-Short
 *             syndrome, preachy boredom, archive/same-day repetition, and visual engine
 *             leverage — issuing a binding `SELECT` or `REJECT_ALL` verdict.
 *
 * ZERO I/O: Never imports D1, fetch, _application/*, _infrastructure/*, or api/*.
 */

import { detect14DayMeetingRepetition } from './repetition-and-scripture-policy.js';
import { detectSameDaySiblingWorldCollision } from '../context/scoped-context-projector.js';

const MIN_KHALID_APPROVAL_SCORE = 70;

/**
 * Normalizes and validates the 3 documentary pitches from Stage 1A (Kareem + Marwan + Salma).
 */
export function normalizeMiniLongformPitches(raw) {
  const list = Array.isArray(raw?.pitches)
    ? raw.pitches
    : (Array.isArray(raw) ? raw : []);
  const clean = [];
  const seenTitles = new Set();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const title_ar = String(item.title_ar || '').trim().slice(0, 92);
    const topic_ar = String(item.topic_ar || title_ar).trim().slice(0, 180);
    const hook_ar = String(item.hook_ar || '').trim().slice(0, 220);
    const why_longform_ar = String(
      item.why_longform_not_stretched_short_ar || item.why_longform_ar || '',
    ).trim().slice(0, 260);
    const chaptersRaw = Array.isArray(item.chapter_outline_ar)
      ? item.chapter_outline_ar
      : (Array.isArray(item.chapters_outline_ar) ? item.chapters_outline_ar : []);
    const chapter_outline_ar = chaptersRaw
      .map((c) => String(c || '').trim().slice(0, 90))
      .filter(Boolean)
      .slice(0, 10);

    if (!title_ar || title_ar.length < 8 || chapter_outline_ar.length < 5) continue;
    const key = title_ar.toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    clean.push({
      pitch_index: clean.length,
      title_ar,
      topic_ar,
      hook_ar: hook_ar || title_ar,
      why_longform_not_stretched_short_ar: why_longform_ar,
      chapter_outline_ar,
      visual_angle_ar: String(item.visual_angle_ar || '').trim().slice(0, 220),
      recommended_engine: String(item.recommended_engine || '').trim().slice(0, 48),
      inspired_by_longform_signal: String(item.inspired_by_longform_signal || '').trim().slice(0, 80),
      estimated_watch_hours_appeal_ar: String(item.estimated_watch_hours_appeal_ar || '').trim().slice(0, 180),
    });
    if (clean.length >= 3) break;
  }

  return {
    ok: clean.length >= 2,
    pitches: clean,
    reason: clean.length >= 2 ? 'VALID_PITCH_SLATE' : 'INSUFFICIENT_DISTINCT_DOCUMENTARY_PITCHES',
  };
}

/**
 * Deterministic adjudication of Khalid (AGT-14)'s binding critique verdict on the 3 pitches.
 * Enforces BOTH Khalid's editorial veto (`REJECT_ALL` / `stretched_short` / low score)
 * AND deterministic 14-day + same-day Shorts anti-repetition guards BEFORE writing 800+ words!
 */
export function adjudicateMiniLongformCouncilSelection(pitches = [], khalidRaw = null, {
  recentRepWindow = null,
  todaySiblings = [],
} = {}) {
  const list = Array.isArray(pitches) ? pitches : [];
  if (!list.length) {
    return { approved: false, code: 'NO_LONGFORM_PITCHES', notes_ar: ['لا توجد أفكار وثائقية صالحة للتقييم.'] };
  }
  if (!khalidRaw || typeof khalidRaw !== 'object') {
    return { approved: false, code: 'KHALID_CRITIQUE_UNVERIFIED', notes_ar: ['تعذر الحصول على حكم نقدي مستقل من خالد (AGT-14).'] };
  }

  const rawVerdict = String(khalidRaw.verdict || khalidRaw.decision || '').trim().toUpperCase();
  const vetoedReasons = Array.isArray(khalidRaw.vetoed_reasons_ar)
    ? khalidRaw.vetoed_reasons_ar.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  const requiredFixes = Array.isArray(khalidRaw.required_structural_fixes_ar)
    ? khalidRaw.required_structural_fixes_ar.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  const pitchAudits = Array.isArray(khalidRaw.pitch_audits) ? khalidRaw.pitch_audits : [];

  if (rawVerdict === 'REJECT_ALL' || rawVerdict === 'REJECT' || rawVerdict === 'VETO') {
    return {
      approved: false,
      code: 'KHALID_LONGFORM_VETO_ALL',
      verdict: 'REJECT_ALL',
      notes_ar: [
        String(khalidRaw.summary_ar || 'رفض خالد (AGT-14) جميع الأفكار الثلاثة المقترحة لضعف القوس الدرامي أو التكرار.').trim(),
        ...vetoedReasons,
        ...requiredFixes,
      ].filter(Boolean).slice(0, 5),
      pitch_audits: pitchAudits,
    };
  }

  const findAudit = (idx) => pitchAudits.find((a) => Number(a?.pitch_index) === idx) || pitchAudits[idx] || {};
  const checkDeterministicCollision = (pitch) => {
    const rep = recentRepWindow
      ? detect14DayMeetingRepetition(
          { today_primary_slot: { surah_ayah_ref: null, title_ar: pitch.title_ar, topic_ar: pitch.topic_ar } },
          recentRepWindow,
        )
      : { repeated: false, reasons: [] };
    const sib = (Array.isArray(todaySiblings) ? todaySiblings : []).find((s) =>
      detectSameDaySiblingWorldCollision(
        { title_ar: pitch.title_ar, topic_ar: pitch.topic_ar, hook_ar: pitch.hook_ar, script: { topic_ar: pitch.topic_ar } },
        s,
      ).collided,
    );
    return {
      collided: Boolean(rep.repeated || sib),
      reason_ar: sib
        ? `تتشابه مع شورت اليوم («${sib.title_ar}»)`
        : (rep.repeated ? `تتكرر مع أرشيف آخر 14 يوماً (${(rep.reasons || []).join(', ')})` : ''),
    };
  };

  const preferredIdx = Number.isInteger(Number(khalidRaw.winning_index))
    ? Number(khalidRaw.winning_index)
    : 0;
  const candidateOrder = [
    preferredIdx,
    ...list.map((_, i) => i).filter((i) => i !== preferredIdx),
  ].filter((i) => i >= 0 && i < list.length);

  const deterministicRejects = [];
  for (const idx of candidateOrder) {
    const pitch = list[idx];
    const audit = findAudit(idx);
    const isPrimaryChoice = idx === preferredIdx;
    const score = Number.isFinite(Number(audit?.score))
      ? Number(audit.score)
      : (isPrimaryChoice ? Number(khalidRaw.winning_score ?? 80) : 0);
    const isStretchedShort = Boolean(audit?.is_stretched_short === true);
    const isBoringPreachy = Boolean(audit?.is_preachy_or_boring === true);
    const isVetoedByKhalid = Boolean(audit?.vetoed === true || String(audit?.decision || '').toUpperCase() === 'VETO');

    if (isVetoedByKhalid || isStretchedShort || isBoringPreachy || score < (isPrimaryChoice ? MIN_KHALID_APPROVAL_SCORE : 75)) {
      deterministicRejects.push(
        `الفكرة #${idx + 1} («${pitch.title_ar}»): مستبعدة من خالد (الدرجة=${score}${isStretchedShort ? '، شورت ممطوط' : ''}${isBoringPreachy ? '، وعظ جاف' : ''}).`,
      );
      continue;
    }

    const col = checkDeterministicCollision(pitch);
    if (col.collided) {
      deterministicRejects.push(`الفكرة #${idx + 1} («${pitch.title_ar}»): مرفوضة حتمياً لأنها ${col.reason_ar}.`);
      continue;
    }

    return {
      approved: true,
      code: 'KHALID_LONGFORM_PITCH_APPROVED',
      verdict: 'SELECT',
      winning_index: idx,
      promoted_alternate: !isPrimaryChoice,
      winning_score: score,
      winning_pitch: pitch,
      khalid_summary_ar: String(khalidRaw.summary_ar || audit?.critique_ar || 'اختار خالد الفكرة الأقوى لساعات المشاهدة وبناء الفصول.').trim().slice(0, 320),
      required_structural_fixes_ar: requiredFixes.slice(0, 4),
      vetoed_reasons_ar: [...vetoedReasons, ...deterministicRejects].slice(0, 4),
      pitch_audits: pitchAudits,
    };
  }

  return {
    approved: false,
    code: 'KHALID_OR_DETERMINISTIC_ALL_REJECTED',
    verdict: 'REJECT_ALL',
    notes_ar: [
      ...deterministicRejects,
      ...vetoedReasons,
      ...requiredFixes,
    ].filter(Boolean).slice(0, 5),
    pitch_audits: pitchAudits,
  };
}

/**
 * Pure Multi-Wave Saga v2 Planner (Zero-I/O):
 * Splits an approved 6–9 chapter Long-Form documentary outline into two bounded
 * generation waves (Act I + Packaging, Act II Continuity) so neither LLM call
 * ever exceeds Cloudflare Worker latency or 4096-token output caps.
 */
export function planLongformSagaWaves(winningPitch = {}, lfPolicy = {}) {
  const minCh = Math.max(5, Math.min(9, Number(lfPolicy?.chapters_min || 6)));
  const maxCh = Math.max(minCh, Math.min(10, Number(lfPolicy?.chapters_max || 9)));
  const rawOutline = Array.isArray(winningPitch?.chapter_outline_ar)
    ? winningPitch.chapter_outline_ar.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  const totalChapters = Math.max(minCh, Math.min(maxCh, rawOutline.length || minCh));
  const paddedOutline = Array.from({ length: totalChapters }, (_, idx) =>
    rawOutline[idx] || `الفصل ${idx + 1}`,
  );
  const act1Count = Math.max(3, Math.min(totalChapters - 2, Math.ceil(totalChapters / 2)));
  const act2Count = Math.max(2, totalChapters - act1Count);
  return {
    total_chapters: totalChapters,
    act1_count: act1Count,
    act2_count: act2Count,
    act1_outlines: paddedOutline.slice(0, act1Count),
    act2_outlines: paddedOutline.slice(act1Count, act1Count + act2Count),
  };
}

/**
 * Extracts a compact continuity bridge from Act I so Act II continues the exact
 * narrative arc, emotional register, and voice without repeating earlier chapters.
 */
export function extractLongformSagaContinuity(act1Scenes = []) {
  const list = Array.isArray(act1Scenes) ? act1Scenes.filter((s) => s && typeof s === 'object') : [];
  const titles = list.map((s, idx) => `${idx + 1}) ${String(s.chapter_title_ar || s.on_screen_title_ar || `الفصل ${idx + 1}`).trim()}`);
  const lastScene = list[list.length - 1] || {};
  const lastVoiceover = String(lastScene.voiceover || '').trim();
  const tailText = lastVoiceover.length > 260 ? `…${lastVoiceover.slice(-260).trim()}` : lastVoiceover;
  return {
    act1_chapter_titles_ar: titles,
    last_chapter_title_ar: String(lastScene.chapter_title_ar || lastScene.on_screen_title_ar || '').trim(),
    last_voiceover_tail_ar: tailText,
  };
}

/**
 * Deterministic assembler that merges Stage 2A (Packaging + Act I) and Stage 2B (Act II)
 * into a single coherent Long-Form draft with locked voice/dialect/engine continuity.
 */
export function assembleLongformSagaDraft(wave2a, wave2b, { winningPitch = null, lfPolicy = null } = {}) {
  if (!wave2a || typeof wave2a !== 'object' || !Array.isArray(wave2a?.script?.scenes)) {
    return { ok: false, code: 'SAGA_WAVE_2A_INVALID', draft: null };
  }
  const act1Scenes = wave2a.script.scenes.filter((s) => s && typeof s === 'object');
  const rawAct2 = Array.isArray(wave2b?.scenes)
    ? wave2b.scenes
    : (Array.isArray(wave2b?.script?.scenes) ? wave2b.script.scenes : []);
  const act2Scenes = rawAct2.filter((s) => s && typeof s === 'object');
  if (act1Scenes.length < 2 || act2Scenes.length < 1) {
    return {
      ok: false,
      code: act1Scenes.length < 2 ? 'SAGA_WAVE_2A_TOO_FEW_SCENES' : 'SAGA_WAVE_2B_EMPTY',
      draft: null,
    };
  }

  const lockedVoice = String(wave2a.script.voice_name || act1Scenes[0]?.voice_name || '').trim();
  const lockedDialect = String(wave2a.script.dialect || wave2a.dialect || '').trim();
  const defaultVisualSource = String(act1Scenes[0]?.visual_source || '').trim();
  const seenVoiceovers = new Set(
    act1Scenes.map((s) => String(s.voiceover || '').trim().replace(/\s+/g, ' ')).filter(Boolean),
  );

  const normalizedAct2 = [];
  for (let i = 0; i < act2Scenes.length; i += 1) {
    const raw = act2Scenes[i];
    const voNorm = String(raw.voiceover || '').trim().replace(/\s+/g, ' ');
    if (voNorm && seenVoiceovers.has(voNorm)) continue;
    if (voNorm) seenVoiceovers.add(voNorm);
    const chNum = act1Scenes.length + normalizedAct2.length + 1;
    normalizedAct2.push({
      ...raw,
      scene_role: String(raw.scene_role || `chapter_${chNum}`).trim(),
      chapter_title_ar: String(raw.chapter_title_ar || raw.on_screen_title_ar || `الفصل ${chNum}`).trim(),
      ...(lockedVoice ? { voice_name: raw.voice_name || lockedVoice, locked_voice: raw.locked_voice || lockedVoice } : {}),
      ...(defaultVisualSource && !raw.visual_source ? { visual_source: defaultVisualSource } : {}),
    });
  }

  const maxCh = Math.max(6, Math.min(12, Number(lfPolicy?.chapters_max || 9) + 1));
  const mergedScenes = [...act1Scenes, ...normalizedAct2].slice(0, maxCh);

  const mergedDraft = {
    ...wave2a,
    format: 'long',
    ...(lockedDialect ? { dialect: lockedDialect } : {}),
    topic_ar: String(wave2a.topic_ar || winningPitch?.topic_ar || wave2a.title_ar || '').trim(),
    ...(wave2b?.pinned_comment_ar && !wave2a.pinned_comment_ar ? { pinned_comment_ar: wave2b.pinned_comment_ar } : {}),
    script: {
      ...wave2a.script,
      ...(lockedDialect ? { dialect: lockedDialect } : {}),
      ...(lockedVoice ? { voice_name: lockedVoice } : {}),
      scenes: mergedScenes,
      saga_multi_wave: {
        mode: 'two_wave_checkpointed_v2',
        act1_chapters: act1Scenes.length,
        act2_chapters: normalizedAct2.length,
        total_chapters: mergedScenes.length,
      },
    },
  };

  return {
    ok: mergedScenes.length >= 5,
    code: mergedScenes.length >= 5 ? 'SAGA_DRAFT_ASSEMBLED' : 'SAGA_MERGED_TOO_FEW_CHAPTERS',
    draft: mergedDraft,
    act1_chapters: act1Scenes.length,
    act2_chapters: normalizedAct2.length,
    total_chapters: mergedScenes.length,
  };
}
