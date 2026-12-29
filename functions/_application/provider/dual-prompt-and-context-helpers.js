/**
 * P2Media Clean Architecture — Council Prompt & Backup Normalizer Helpers (Application)
 * =====================================================================================
 */

import { choicePrompt, versePolicy } from "../../_studio-remediation.js";
import { validateCouncilField } from "../../_r003-validation-contracts.js";
import { getCouncilCraftDigest } from "../../_omega-employee-craft-library.js";
import {
  CANONICAL_AGENT_BY_ID,
  CREATOR_AGENTS_10,
  DEFAULT_CHANNELS,
  extractJsonSafe,
} from "../../_creator-core.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import { CANONICAL_THEME_AXES } from "../../_domain/media/repetition-and-scripture-policy.js";

export function normalizeBackupCouncilJson(rawText, { councilParser = null, channelId = 'tamanina_space' } = {}) {
  const parsed = extractJsonSafe(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return rawText;
  if (!parsed.today_primary_slot || typeof parsed.today_primary_slot !== 'object'
      || !parsed.today_secondary_slot || typeof parsed.today_secondary_slot !== 'object') {
    return rawText;
  }
  const toAsciiDigits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const cleanField = (val) => {
    if (typeof val !== 'string') return '';
    // C03: Preserve original Arabic meaning without blind 15-word clipping; strip only control chars & raw URLs,
    // and cap only extreme runaway payloads past the hard safety limit.
    let s = val
      .replace(/[\u0000-\u001f]+/g, ' ')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\bhttps?:/gi, '')
      .replace(/\s+/gu, ' ')
      .trim();
    if (!s) return '';
    if (s.length > 600) s = s.slice(0, 600).trim();
    return s;
  };
  const isValidField = (v) => validateCouncilField(v).ok && !containsCredentialPattern(v);
  const out = {
    meeting_summary_ar: cleanField(parsed.meeting_summary_ar),
    limitation_ar: cleanField(parsed.limitation_ar),
    pre_release_check_ar: cleanField(parsed.pre_release_check_ar),
  };
  if (parsed.day_decision === 'HOLD_DAY') out.day_decision = 'HOLD_DAY';
  const dn = cleanField(parsed.dissent_notes_ar);
  if (isValidField(dn)) out.dissent_notes_ar = dn;
  if (Array.isArray(parsed.rejected_candidates)) {
    const cleanedRej = [];
    for (const item of parsed.rejected_candidates) {
      if (cleanedRej.length >= 4) break;
      if (typeof item === 'string') {
        const c = cleanField(item);
        if (isValidField(c)) cleanedRej.push(c);
      } else if (item && typeof item === 'object') {
        const t = cleanField(item.topic_ar);
        const r = cleanField(item.reason_ar);
        if (isValidField(t) && isValidField(r)) cleanedRej.push({ topic_ar: t, reason_ar: r });
      }
    }
    if (cleanedRej.length > 0) out.rejected_candidates = cleanedRej;
  }
  const vPolicy = versePolicy(channelId);
  for (const [idx, slotKey] of ['today_primary_slot', 'today_secondary_slot'].entries()) {
    const rawSlot = parsed[slotKey];
    const roleMatch = /\b(AGT-\d{2})\b/i.exec(String(rawSlot.owner_role_id || ''));
    const extractedRole = roleMatch ? roleMatch[1].toUpperCase() : '';
    const ownerRoleId = Object.hasOwn(CANONICAL_AGENT_BY_ID, extractedRole)
      ? extractedRole
      : (idx === 0 ? 'AGT-04' : 'AGT-15');
    const decRaw = String(rawSlot.decision || '').trim().toUpperCase();
    const slotDecision = ['APPROVE_SLOT', 'REJECT_IDEA', 'HOLD_DAY'].includes(decRaw)
      ? decRaw
      : (decRaw === 'REJECT' || decRaw === 'REJECTED' ? 'REJECT_IDEA' : (decRaw === 'HOLD' ? 'HOLD_DAY' : 'APPROVE_SLOT'));
    const slotOut = {
      decision: slotDecision,
      topic_ar: cleanField(rawSlot.topic_ar),
      hook_ar: cleanField(rawSlot.hook_ar),
      why_chosen_ar: cleanField(rawSlot.why_chosen_ar),
      owner_role_id: ownerRoleId,
      next_action_ar: cleanField(rawSlot.next_action_ar),
      acceptance_metric_ar: cleanField(rawSlot.acceptance_metric_ar),
    };
    const rawAxis = String(rawSlot.theme_axis || '').trim().toLowerCase();
    if (CANONICAL_THEME_AXES.includes(rawAxis)) {
      slotOut.theme_axis = rawAxis;
    }
    const hmMatch = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(toAsciiDigits(rawSlot.recommended_publish_time_cairo || ''));
    if (hmMatch) {
      slotOut.recommended_publish_time_cairo = `${hmMatch[1].padStart(2, '0')}:${hmMatch[2]}`;
    }
    const ptr = cleanField(rawSlot.publish_time_rationale_ar);
    if (isValidField(ptr)) {
      slotOut.publish_time_rationale_ar = ptr;
    }
    if (vPolicy === 'OPTIONAL') {
      const refMatch = /(\d{1,3})\s*[:：]\s*(\d{1,3})/.exec(toAsciiDigits(rawSlot.surah_ayah_ref ?? ''));
      const cleanRef = refMatch ? `${Number(refMatch[1])}:${Number(refMatch[2])}` : '';
      const rawVMode = String(rawSlot.verse_mode || '').trim().toUpperCase();
      if (rawVMode === 'REFLECTION_ONLY' || !cleanRef) {
        slotOut.verse_mode = 'REFLECTION_ONLY';
      } else {
        slotOut.verse_mode = 'AYAH_ANCHORED';
        slotOut.surah_ayah_ref = cleanRef;
      }
    }
    out[slotKey] = slotOut;
  }
  const compact = (v) => String(v || '').normalize('NFKC').replace(/[\p{P}\p{Z}\p{M}]/gu, '');
  if (out.today_primary_slot.next_action_ar
      && compact(out.today_primary_slot.next_action_ar) === compact(out.today_secondary_slot.next_action_ar)) {
    const baseWords = out.today_secondary_slot.next_action_ar.split(/\s+/u).slice(0, 13);
    out.today_secondary_slot.next_action_ar = cleanField(`${baseWords.join(' ')} للحلقة الثانية`);
  }
  let serialized = JSON.stringify(out);
  if (typeof councilParser === 'function' && !councilParser({ text: serialized }, channelId) && vPolicy === 'OPTIONAL') {
    for (const sk of ['today_primary_slot', 'today_secondary_slot']) {
      if (out[sk]?.verse_mode === 'AYAH_ANCHORED') {
        out[sk].verse_mode = 'REFLECTION_ONLY';
        delete out[sk].surah_ayah_ref;
      }
    }
    serialized = JSON.stringify(out);
  }
  return serialized;
}

/**
 * Budget-aware timeout allocator shared by Council, Workday, Studio, and Telegram Paid -> Gemini Backup cascades.
 * Guarantees Google Gemini Backup ALWAYS receives a viable window (>= reserveForBackupMs) instead of starving at 0ms.
 * Returns `0` when remaining Worker budget is already tight (< reserveForBackupMs + 2s) so callers skip slow Paid
 * and route straight to fast $0.00 Google Gemini Backup.
 */

export function publicCouncilPrompt(channelId,publicSubscribers,publicVideoCount,councilAntiRepetitionLines=[],editorialContext) {
  if (editorialContext===undefined) {
    const brief=DEFAULT_CHANNELS.find(ch=>ch.id===channelId)?.niche_ar?.split(' (')[0];
    editorialContext=brief?'Channel anchor (values compass, NOT a topic cage): '+brief+'. Bring bold, fresh, out-of-the-box ideas, angles, stories, parables, psychological/historical/everyday perspectives, and creative formats freely as long as they stay respectful, authentic, and within ethical/Sharia red lines. Staff specialties describe skills, not the channel genre. Flag only real ethical, safety, or cross-channel conflicts—never reject creative originality.':'';
  }
  return [
    'You are convening an editorial Council. Write in natural Egyptian Arabic.',
    editorialContext,
    `Only verified public context: ${publicSubscribers} public subscribers and ${publicVideoCount} public videos.`,
    ...councilAntiRepetitionLines,
    'Choose two distinct ideas and their formats independently based on the channel brief, explain the editorial choice and testable pre-publication QA criterion, and give a hook, accountable role, distinct concrete next action and measurable acceptance criterion for each individual idea. Choose the owner role from the canonical roster on merit. Assigning a role is not evidence of participation.',
    'Canonical roster: ' + CREATOR_AGENTS_10.map(agent => agent.id + ' ' + agent.role_en).join('; '),
    getCouncilCraftDigest({ maxChars: 950 }),
    'Use any verified metrics, viewer comments, Marwan (AGT-02) competitor viral secrets, and optional Egypt public trends (Google queries / YouTube Egypt trending titles) provided above freely when relevant to channel values — or choose evergreen topics independently if no trend fits. Never copy competitors verbatim and never invent unseen trends, metrics, or preferences; say clearly what remains unknown and what must be checked before production release.',
    'Do not claim any real action or add dates, production instructions, external URLs, quotations or unverified facts. No queue, schedule, runtime commands, or publishing.',
    'Write EVERY Arabic text value, including topics, hooks, metrics and limitations, as 4 to 16 words, 12 to 200 characters (give hooks a sharp contrast/curiosity twist that stops the scroll in 0.5-2 seconds). No line breaks inside values. Omit unused optional fields, never output empty strings. Owner IDs must exactly match AGT-NN from the roster. JSON must be complete and unwrapped.',
    versePolicy(channelId)==='OPTIONAL' ? choicePrompt : '',
    'Put decision inside EACH slot, replacing the options with ONE of APPROVE_SLOT or REJECT_IDEA. For a strategic stop add day_decision HOLD_DAY at root. Use only the shown keys and specified optional fields.',
    `Optional per-slot fields: theme_axis (choose TWO DIFFERENT axes across primary vs secondary from: ${CANONICAL_THEME_AXES.join(' | ')}), recommended_publish_time_cairo (HH:MM 24h Cairo time chosen freely for channel audience interest; choose two different hours for primary vs secondary) and publish_time_rationale_ar (4-14 Arabic words explaining why that hour fits the audience).`,
    'Optional root dissent_notes_ar string and rejected_candidates list of up to four {topic_ar,reason_ar} if actually considered. Never invent dissent.',
    'Return JSON ONLY: {"meeting_summary_ar":"","limitation_ar":"","pre_release_check_ar":"","today_primary_slot":{"decision":"APPROVE_SLOT|REJECT_IDEA","theme_axis":"","topic_ar":"","hook_ar":"","why_chosen_ar":"","owner_role_id":"","next_action_ar":"","acceptance_metric_ar":"","recommended_publish_time_cairo":"HH:MM","publish_time_rationale_ar":""},"today_secondary_slot":{"decision":"APPROVE_SLOT|REJECT_IDEA","theme_axis":"","topic_ar":"","hook_ar":"","why_chosen_ar":"","owner_role_id":"","next_action_ar":"","acceptance_metric_ar":"","recommended_publish_time_cairo":"HH:MM","publish_time_rationale_ar":""}}',
  ].join('\n');
}

