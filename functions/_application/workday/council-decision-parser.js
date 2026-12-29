/**
 * P2Media Clean Architecture — Public Council Decision Parser (Application)
 * =========================================================================
 * Decouples council JSON validation from HTTP controller functions/api/meeting.js
 * so provider/workday use cases never import upward into api/*.
 */

import { CANONICAL_AGENT_BY_ID } from "../../_creator-core.js";
import { verseChoice } from "../../_studio-remediation.js";
import { validateCouncilField } from "../../_r003-validation-contracts.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import { CANONICAL_THEME_AXES, parseValidSurahAyahRef } from "../../_domain/media/repetition-and-scripture-policy.js";

export function parsePublicCouncilDecision(result, channelId='tamanina_space') {
  let raw;
  try { raw = JSON.parse(result?.text); } catch { return null; }
  const field = value => typeof value === 'string' && !containsCredentialPattern(value) && validateCouncilField(value).ok;
  const textFields = ['meeting_summary_ar', 'limitation_ar', 'pre_release_check_ar'];
  const plans = ['today_primary_slot', 'today_secondary_slot'];
  const planFields = ['topic_ar', 'hook_ar', 'why_chosen_ar', 'next_action_ar', 'acceptance_metric_ar'];
  if (!raw || Object.keys(raw).some(k=>![...textFields,...plans,'dissent_notes_ar','rejected_candidates','day_decision'].includes(k)) || !textFields.every(key => field(raw[key]))) return null;
  const staged = Object.fromEntries(textFields.map(key => [key, raw[key].trim()]));
  if(raw.day_decision==='HOLD_DAY') staged.day_decision='HOLD_DAY';
  if(Object.hasOwn(raw,'dissent_notes_ar')){
    if(!field(raw.dissent_notes_ar)) return null;
    staged.dissent_notes_ar=raw.dissent_notes_ar.trim();
  }
  if(Object.hasOwn(raw,'rejected_candidates')){
    const list=raw.rejected_candidates;
    if(!Array.isArray(list)||list.length>4||!list.every(v=>field(v)||(v&&Object.keys(v).length===2&&field(v.topic_ar)&&field(v.reason_ar)))) return null;
    staged.rejected_candidates=list;
  }
  for (const key of plans) {
    const plan = raw[key];
    if (!plan || Object.keys(plan).some(k=>![...planFields,'decision','theme_axis','owner_role_id','surah_ayah_ref','verse_mode','recommended_publish_time_cairo','publish_time_rationale_ar'].includes(k)) || !Object.hasOwn(CANONICAL_AGENT_BY_ID, plan.owner_role_id)
        || !planFields.every(name => field(plan[name]))) return null;
    staged[key] = { ...Object.fromEntries(planFields.map(name => [name, plan[name].trim()])), owner_role_id: plan.owner_role_id };
    if (plan.theme_axis!==undefined) {
      if (typeof plan.theme_axis !== 'string' || !CANONICAL_THEME_AXES.includes(plan.theme_axis.trim())) return null;
      staged[key].theme_axis = plan.theme_axis.trim();
    }
    if (plan.decision!==undefined) {
      if (!['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(plan.decision)) return null;
      staged[key].decision=plan.decision;
    }
    if (plan.recommended_publish_time_cairo!==undefined) {
      const hmMatch = String(plan.recommended_publish_time_cairo || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (!hmMatch) return null;
      staged[key].recommended_publish_time_cairo = `${hmMatch[1].padStart(2, '0')}:${hmMatch[2]}`;
    }
    if (plan.publish_time_rationale_ar!==undefined) {
      if (!field(plan.publish_time_rationale_ar)) return null;
      staged[key].publish_time_rationale_ar = plan.publish_time_rationale_ar.trim();
    }
    const choice = verseChoice(channelId,plan,parseValidSurahAyahRef);
    if (choice.error) return null;
    if (plan.verse_mode) staged[key].verse_mode=choice.mode;
    if (choice.ref) staged[key].surah_ayah_ref=choice.ref;
  }
  const compact = value => value.normalize('NFKC').replace(/[\p{P}\p{Z}\p{M}]/gu, '');
  if (['topic_ar', 'next_action_ar'].some(key => compact(staged[plans[0]][key]) === compact(staged[plans[1]][key]))) return null;
  return staged;
}

