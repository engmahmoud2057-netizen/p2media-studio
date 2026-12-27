/**
 * P2Media Clean Architecture — Telegram Executive Pure Policies (Domain)
 * =======================================================================
 * 100% pure zero-I/O policies: categories, priorities, aliases, hashing, reply sanitization.
 */

import { containsCredentialPattern } from "../security/credential-policy.js";

export const SENSITIVE_EXTERNAL_ACTIONS = Object.freeze([
  'youtube_publish',
  'live_flag_enable',
  'strategy_live_promote',
  'external_outreach',
  'billing_change',
]);
export const SENSITIVE_ACTION_SET = new Set(SENSITIVE_EXTERNAL_ACTIONS);

export const PROACTIVE_CATEGORIES = Object.freeze([
  'independent_discovery',
  'validated_learning',
  'improved_strategy',
  'important_disagreement',
  'production_incident',
  'business_opportunity',
  'decision_requiring_approval',
]);
export const INSTITUTIONAL_REPORT_CATEGORIES = Object.freeze([
  'workday_report',
  'council_report',
  'studio_release_report',
  'report_delivery_alert',
]);
export const PROACTIVE_CATEGORY_SET = new Set(PROACTIVE_CATEGORIES);
export const INSTITUTIONAL_REPORT_CATEGORY_SET = new Set(INSTITUTIONAL_REPORT_CATEGORIES);
export const MANDATORY_INSTITUTIONAL_REPORT_CATEGORIES = new Set([
  'workday_report',
  'council_report',
  'studio_release_report',
]);

export const PRIORITY_RANK = Object.freeze({ CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 });

// Per-chat async lock to handle concurrent Founder requests deterministically without race conditions

export function simpleHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h${(h >>> 0).toString(16)}`;
}

// Read lazily because the registry also imports the task handlers in this module.
// Discovery is shared. Founder, paused-channel and kill-switch checks remain at invocation.

export const EMPLOYEE_NAME_ALIASES = Object.freeze([
  { id: 'AGT-01', patterns: [/كريم/i, /karim/i, /kareem/i, /\bagt-01\b/i] },
  { id: 'AGT-02', patterns: [/مروان/i, /marwan/i, /\bagt-02\b/i] },
  { id: 'AGT-03', patterns: [/سلم[ىي]/i, /salma/i, /\bagt-03\b/i] },
  { id: 'AGT-04', patterns: [/(?:^|[\s،,يا])نور(?:$|[\s،,!.؟?])/i, /\bnour\b/i, /\bagt-04\b/i] },
  { id: 'AGT-05', patterns: [/يارا/i, /yara/i, /\bagt-05\b/i] },
  { id: 'AGT-06', patterns: [/فارس/i, /fares/i, /\bagt-06\b/i] },
  { id: 'AGT-07', patterns: [/هاجر/i, /hager/i, /hagar/i, /\bagt-07\b/i] },
  { id: 'AGT-08', patterns: [/[آأا]دم/i, /\badam\b/i, /\bagt-08\b/i] },
  { id: 'AGT-09', patterns: [/جن[ىي]/i, /\bjana\b/i, /\bagt-09\b/i] },
  { id: 'AGT-10', patterns: [/طارق/i, /tarek/i, /\bagt-10\b/i] },
  { id: 'AGT-11', patterns: [/ليل[ىي]/i, /laila/i, /layla/i, /\bagt-11\b/i] },
  { id: 'AGT-12', patterns: [/مازن/i, /mazen/i, /\bagt-12\b/i] },
  { id: 'AGT-13', patterns: [/نادي[ةه]/i, /nadia/i, /\bagt-13\b/i] },
  { id: 'AGT-14', patterns: [/خالد/i, /khaled/i, /khalid/i, /\bagt-14\b/i] },
  { id: 'AGT-15', patterns: [/مالك/i, /malek/i, /malik/i, /\bagt-15\b/i] },
  { id: 'AGT-16', patterns: [/يوسف/i, /youssef/i, /yousef/i, /yusuf/i, /\bagt-16\b/i] },
]);


export function sanitizeOutgoingExecutiveReply(text = '') {
  let out = String(text || '');
  out = out.replace(/<thought>[\s\S]*?<\/thought>/gi, '');
  out = out.replace(/\[INTERNAL_TRACE\][\s\S]*?\[\/INTERNAL_TRACE\]/gi, '');
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/ya29\.[0-9A-Za-z_-]{15,}/g, '[REDACTED_SECRET]');
  out = out.replace(/1\/\/[0-9A-Za-z_-]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/GOCSPX-[0-9A-Za-z_-]{10,}/g, '[REDACTED_SECRET]');
  out = out.replace(/ghp_[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/\b(?:client_secret|refresh_token|access_token|api_key|studio_bridge_key|founder_auth_token)\s*[:=]\s*['"]?[A-Za-z0-9_./-]{6,}/gi, '[REDACTED_SECRET]');
  return out.trim().slice(0, 24000);
}

