/**
 * P2Media Clean Architecture — Executive Tools Pure Sanitization, Auth Policy & Compaction (Domain)
 * =================================================================================================
 * 100% pure zero-I/O rules: credential scrubbing, arg sanitization, task-type allowlists,
 * JSON compaction, and synthesis payload trimming.
 */

import { containsCredentialPattern } from "../security/credential-policy.js";
import { detectCrossChannelContamination } from "../media/creator-core-policies.js";

export function compactJson(obj, maxChars = 1800) {
  const raw = JSON.stringify(obj ?? null);
  if (!raw) return 'null';
  return raw.length > maxChars ? `${raw.slice(0, maxChars)}...(trimmed)` : raw;
}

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

export function sanitizeArgsRecursive(value, channelId) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (containsCredentialPattern(value)) {
      throw new Error('EXECUTIVE_TOOL_CREDENTIAL_BLOCKED');
    }
    if (channelId) {
      const check = detectCrossChannelContamination(channelId, value);
      if (check.contaminated) {
        throw new Error(`EXECUTIVE_TOOL_CROSS_CHANNEL_BLOCKED:${check.reason || channelId}`);
      }
    }
    return sanitizeOutgoingExecutiveReply(value).slice(0, 1200);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item) => sanitizeArgsRecursive(item, channelId));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 20)) {
      out[String(k).slice(0, 64)] = sanitizeArgsRecursive(v, channelId);
    }
    return out;
  }
  return value;
}

export function computeStalenessHours(updatedAt, nowMs = Date.now()) {
  if (!updatedAt) return null;
  const s = String(updatedAt).trim();
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(s) ? s : `${s.replace(' ', 'T')}+02:00`;
  const ts = Date.parse(normalized);
  if (!Number.isFinite(ts)) return null;
  return Number(Math.max(0, (nowMs - ts) / 3600000).toFixed(1));
}


export const PREAUTHORIZED_INTERNAL_TASK_TYPES = new Set([
  'INTERNAL_INVESTIGATION',
  'QUALITY_AUDIT',
  'SEO_TITLE_AUDIT',
  'CREATIVE_REFINEMENT',
  'TELEMETRY_DIAGNOSTIC',
  'REMEDIATION_PLAN',
  'RESEARCH_ANALYSIS',
  'FOLLOWUP_REVIEW',
  'FOLLOW_UP',
  'COMMENT_ANALYSIS',
]);

export const PAUSED_CHANNEL_READONLY_TASK_TYPES = new Set([
  'INTERNAL_INVESTIGATION',
  'QUALITY_AUDIT',
  'TELEMETRY_DIAGNOSTIC',
  'RESEARCH_ANALYSIS',
]);

export const FORBIDDEN_EXECUTIVE_TASK_PATTERN = /(?:\b(?:PUBLISH|UPLOAD|YOUTUBE_UPLOAD|TIKTOK_UPLOAD|SPEND|BILLING|PAYMENT|DEPLOY|MERGE_PR|GENESIS|IMMUTABLE_KERNEL|CREDENTIAL|OAUTH|SECRET_KEY|API_KEY|DROP_TABLE|DELETE_DB)\b|\bV4\b|\bV5\b|نشر على يوتيوب|رفع على يوتيوب|رفع يوتيوب|تعديل الميزانية|صرف فلوس|تعديل النواة|فتح جينيسيس)/i;

/**
 * Server-validated authorization gate for `create_durable_executive_task`.
 * A correlation ID or prefix NEVER grants permission on its own:
 *   1) Kill switch must be inactive (`kill_switch_active === 0`).
 *   2) Canonical owner employee must exist in `CANONICAL_AGENT_BY_ID`.
 *   3) Objective and task_type must pass forbidden side-effect/governance blocklist.
 *   4) Server-authenticated `founderAuthorized === true` is mandatory.
 *   5) `task_type` must be in `PREAUTHORIZED_INTERNAL_TASK_TYPES` (and `PAUSED_CHANNEL_READONLY_TASK_TYPES` on paused channels).
 *   6) Durable authorization receipt (`EXECUTIVE_TASK_AUTHORIZED_RECEIPT`) must be persisted in `omega_audit_log`
 *      BEFORE task creation; only then is a receipt-bound correlation ID (`OMG-AUTHTSK-...`) minted.
 */

export function compactToolResultForSynthesis(toolRes = {}) {
  const base = {
    tool: toolRes.tool,
    ok: Boolean(toolRes.ok),
    blocked_by_safety_gate: Boolean(toolRes.blocked_by_safety_gate) || undefined,
    executed_at_cairo: toolRes.executed_at_cairo,
    created_task_id: toolRes.created_task_id || null,
    experiment_id: toolRes.experiment_id || null,
    summary_ar: toolRes.summary_ar,
    error: toolRes.error || null,
  };
  if (toolRes.data !== undefined && toolRes.data !== null) {
    const raw = JSON.stringify(toolRes.data);
    const TOTAL_CAP = 3200;
    const KEY_CAP = 800;
    const ARRAY_KEY_CAP = 2100;
    if (raw.length <= TOTAL_CAP) {
      base.data = toolRes.data;
    } else if (typeof toolRes.data === 'object' && !Array.isArray(toolRes.data)) {
      const compactObj = {};
      let usedChars = 2;
      for (const [k, v] of Object.entries(toolRes.data)) {
        if (k === 'character_bible' || k === 'character_bible_json' || k === 'raw_payload' || k === 'workflow_runs_full') continue;
        if (usedChars >= TOTAL_CAP) {
          compactObj._trimmed = true;
          break;
        }
        const s = JSON.stringify(v);
        let entry = v;
        if (Array.isArray(v) && s && s.length > ARRAY_KEY_CAP) {
          // Drop whole trailing elements instead of slicing mid-JSON (prevents truncated OMG-TSK-* IDs!).
          const kept = [];
          let len = 2;
          for (const item of v) {
            const is = JSON.stringify(item);
            if (!is) continue;
            if (len + is.length + 1 > ARRAY_KEY_CAP && kept.length > 0) break;
            if (is.length > ARRAY_KEY_CAP && kept.length === 0) break;
            kept.push(item);
            len += is.length + 1;
          }
          entry = kept;
          if (kept.length < v.length) compactObj[`${k}_trimmed_from`] = v.length;
        } else if (s && s.length > KEY_CAP) {
          entry = `${s.slice(0, KEY_CAP)}...(trimmed)`;
        }
        const entryStr = JSON.stringify(entry);
        const entryLen = k.length + (entryStr?.length || 0) + 6;
        if (usedChars + entryLen > TOTAL_CAP && Object.keys(compactObj).length > 0) {
          compactObj._trimmed = true;
          break;
        }
        compactObj[k] = entry;
        usedChars += entryLen;
      }
      base.data = compactObj;
    } else {
      base.data = `${raw.slice(0, TOTAL_CAP)}...(trimmed)`;
    }
  }
  return base;
}

/**
 * Autonomous multi-turn tool discovery, specialist delegation, durable checkpointing, and grounded synthesis loop.
 * Works identically for private Telegram executive conversations and all 12 OMEGA layers / 16 employees.
 */
