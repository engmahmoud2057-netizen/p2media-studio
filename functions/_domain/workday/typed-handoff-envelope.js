/**
 * P2Media Clean Architecture — Typed Workday Handoff Envelope (Domain — 100% Pure, Zero I/O)
 * ==========================================================================================
 * Industry-standard Dual-Envelope & Slot-Isolated Handoff Contract (Google ADK / OpenAI Agents SDK /
 * LangGraph pattern):
 *   - Eliminates fragile regex scraping of Arabic prose for verdicts, titles, SEO tags, and palettes.
 *   - Binds every specialist artifact to an explicit typed `slot_id` (`primary | secondary | global`)
 *     to guarantee 0% cross-slot bleeding between primary and secondary episodes.
 *   - Preserves clean human-readable `summary_ar` for `/astra/` and Telegram UI while exposing
 *     strictly validated `structured` fields for deterministic downstream orchestration.
 *   - 100% backwards-compatible: historical markdown/prose tasks without an envelope fall back cleanly.
 */

export const TYPED_HANDOFF_SCHEMA_VERSION = 'p2media.handoff.v1';

export const VALID_SLOT_IDS = Object.freeze(['primary', 'secondary', 'global']);
const VALID_SLOT_SET = new Set(VALID_SLOT_IDS);

export const VALID_COMPLIANCE_VERDICTS = Object.freeze([
  'APPROVE_SLOT',
  'REVISE_CONTENT',
  'REJECT_TOPIC',
  'HARD_HOLD',
  'HOLD_DAY',
]);
const VALID_VERDICT_SET = new Set(VALID_COMPLIANCE_VERDICTS);

const VALID_HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const VALID_MOTION_MODES = new Set([
  'creative_cinematic_motion_graphics',
  'arabic_kinetic_typography',
  'infographics',
  'timelines',
  'animated_diagrams',
  'whiteboard_animation',
  'islamic_geometric_patterns',
]);

/**
 * Normalizes a slot identifier into `'primary' | 'secondary' | 'global' | null`.
 */
export function normalizeWorkdaySlotId(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (VALID_SLOT_SET.has(s)) return s;
  if (s === 'primary_slot' || s === 'slot_1' || s === '1') return 'primary';
  if (s === 'secondary_slot' || s === 'slot_2' || s === '2') return 'secondary';
  if (s === 'all' || s === 'shared' || s === 'channel' || s === 'both') return 'global';
  return null;
}

/**
 * Maps a typed compliance verdict enum into the canonical orchestrator action token.
 */
export function mapTypedVerdictToAction(verdict) {
  const v = String(verdict || '').trim().toUpperCase();
  if (v === 'APPROVE_SLOT' || v === 'APPROVE') return 'APPROVE_SLOT';
  if (v === 'REVISE_CONTENT' || v === 'REVISE' || v === 'AGT07_REVISION_REQUIRED') return 'REVISE';
  if (v === 'REJECT_TOPIC' || v === 'REJECT_IDEA' || v === 'REJECT') return 'REJECT_IDEA';
  if (v === 'HARD_HOLD' || v === 'HOLD_FOR_PRODUCTION_RELEASE') return 'HARD_HOLD';
  if (v === 'HOLD_DAY') return 'HOLD_DAY';
  return null;
}

function tryParseJsonEnvelope(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const fenced = s.match(/^```(?:json|JSON)?\s*([\s\S]*?)\s*```$/);
  const candidate = fenced ? fenced[1].trim() : s;
  if (!candidate.startsWith('{') || !candidate.endsWith('}')) return null;
  try {
    const obj = JSON.parse(candidate);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    // Never confuse a tool_request control message with a work-product envelope
    if (Object.hasOwn(obj, 'tool_request')) return null;
    return obj;
  } catch {
    return null;
  }
}

function cleanStringList(arr, { maxItems = 16, maxLen = 64 } = {}) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const v = String(item || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Parses and validates a specialist's Dual JSON Envelope (if present) without throwing.
 * Returns `null` when the output is plain Arabic prose/Markdown (100% legacy-safe).
 */
export function parseTypedWorkdayEnvelope(rawText, { role = '', fallbackSlot = null } = {}) {
  const obj = tryParseJsonEnvelope(rawText);
  if (!obj) return null;

  const summaryAr = String(obj.summary_ar || obj.text_ar || obj.notes_ar || obj.decision_ar || '').trim();
  const isDeclaredEnvelope = obj.schema_version === TYPED_HANDOFF_SCHEMA_VERSION
    || Boolean(obj.slot_id || obj.verdict || obj.approved_title_ar || obj.youtube_tags || obj.palette);
  if (!isDeclaredEnvelope) return null;

  // Keep AGT-04 draft_json (`{ verse_mode, surah_ayah_ref, text_ar }`) and AGT-01 review JSON untouched
  if (role === 'AGT-04' && Object.hasOwn(obj, 'verse_mode')) return null;
  if (role === 'AGT-01' && (Object.hasOwn(obj, 'decision_ar') || Object.hasOwn(obj, 'slot_decisions'))) return null;

  const slotId = normalizeWorkdaySlotId(obj.slot_id ?? obj.slot) || normalizeWorkdaySlotId(fallbackSlot) || null;
  const structured = {
    schema_version: TYPED_HANDOFF_SCHEMA_VERSION,
    role: String(role || obj.role || '').trim() || null,
    slot_id: slotId,
  };

  if (role === 'AGT-07' || role === 'AGT-11' || obj.verdict) {
    const rawVerdict = String(obj.verdict || '').trim().toUpperCase();
    const mapped = VALID_VERDICT_SET.has(rawVerdict) ? rawVerdict : null;
    if (mapped) {
      structured.verdict = mapped;
      structured.action = mapTypedVerdictToAction(mapped);
    }
    const revItems = cleanStringList(obj.revision_items, { maxItems: 12, maxLen: 260 });
    if (revItems.length) structured.revision_items = revItems;
  }

  if (role === 'AGT-08' || obj.approved_title_ar || obj.youtube_tags || obj.youtube_hashtags) {
    const title = String(obj.approved_title_ar || '').replace(/\s+/g, ' ').trim();
    if (title.length >= 6 && title.length <= 72) {
      structured.approved_title_ar = title;
    }
    const tags = cleanStringList(obj.youtube_tags, { maxItems: 16, maxLen: 48 });
    if (tags.length) structured.youtube_tags = tags;
    const hashes = cleanStringList(obj.youtube_hashtags, { maxItems: 8, maxLen: 40 })
      .map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '_')}`));
    if (hashes.length) structured.youtube_hashtags = hashes;
  }

  if (role === 'AGT-05' || role === 'AGT-15' || obj.palette) {
    if (obj.palette && typeof obj.palette === 'object' && !Array.isArray(obj.palette)) {
      const bg = VALID_HEX_RE.test(String(obj.palette.bg || '').trim()) ? String(obj.palette.bg).trim().toUpperCase() : null;
      const accent = VALID_HEX_RE.test(String(obj.palette.accent || '').trim()) ? String(obj.palette.accent).trim().toUpperCase() : null;
      const text = VALID_HEX_RE.test(String(obj.palette.text || '').trim()) ? String(obj.palette.text).trim().toUpperCase() : null;
      if (bg || accent || text) {
        structured.palette = { ...(bg ? { bg } : {}), ...(accent ? { accent } : {}), ...(text ? { text } : {}) };
      }
    }
    const pos = String(obj.text_position || '').trim().toLowerCase();
    if (['top', 'center', 'bottom'].includes(pos)) structured.text_position = pos;
    const align = String(obj.text_align || '').trim().toLowerCase();
    if (['right', 'center'].includes(align)) structured.text_align = align;
    if (typeof obj.show_ornament === 'boolean') structured.show_ornament = obj.show_ornament;
    const motion = String(obj.preferred_motion_mode || '').trim();
    if (VALID_MOTION_MODES.has(motion)) structured.preferred_motion_mode = motion;
    const hook = String(obj.thumbnail_hook_ar || '').replace(/\s+/g, ' ').trim();
    if (hook.length >= 2 && hook.length <= 40) structured.thumbnail_hook_ar = hook;
  }

  // Must contain at least one typed domain field plus readable Arabic summary (or fallback synthesis)
  const hasTypedField = Boolean(
    structured.verdict || structured.approved_title_ar || structured.youtube_tags?.length
    || structured.youtube_hashtags?.length || structured.palette || structured.text_position
    || structured.preferred_motion_mode || structured.thumbnail_hook_ar
  );
  if (!hasTypedField) return null;

  let displayAr = summaryAr;
  if (!displayAr) {
    const parts = [];
    if (structured.verdict) parts.push(`الحكم: ${structured.verdict}`);
    if (structured.revision_items?.length) parts.push(`التعديلات: ${structured.revision_items.join(' • ')}`);
    if (structured.approved_title_ar) parts.push(`العنوان المعتمد: «${structured.approved_title_ar}»`);
    if (structured.thumbnail_hook_ar) parts.push(`نص الغلاف: «${structured.thumbnail_hook_ar}»`);
    displayAr = parts.join('\n') || 'تم تسليم مخرج مهيكل معتمد.';
  }

  return {
    structured,
    summary_ar: displayAr,
    slot_id: slotId,
  };
}

/**
 * Returns a concise Dual-Envelope output contract instruction for structured specialist roles
 * (`AGT-05`, `AGT-07`, `AGT-08`) so models emit deterministic typed JSON + clean human `summary_ar`.
 */
export function buildTypedWorkdayEnvelopeInstruction(role, slot = null) {
  const r = String(role || '').trim();
  const slotHint = normalizeWorkdaySlotId(slot) || 'primary | secondary | global';
  if (r === 'AGT-07') {
    return `Output Contract (Typed Dual Envelope — raw JSON only, no markdown fences, keep full Arabic explanation inside summary_ar): {"schema_version":"${TYPED_HANDOFF_SCHEMA_VERSION}","slot_id":"${slotHint}","verdict":"APPROVE_SLOT|REVISE_CONTENT|REJECT_TOPIC|HARD_HOLD|HOLD_DAY","revision_items":["exact required edits if REVISE_CONTENT, else []"],"summary_ar":"المراجعة الشرعية والتحريرية الكاملة بالعامية/العربية للعرض البشري"}. Use REVISE_CONTENT (NOT REJECT_TOPIC) for fixable script/cover/title edits; use REJECT_TOPIC ONLY when rejecting the entire episode concept.`;
  }
  if (r === 'AGT-08') {
    return `Output Contract (Typed Dual Envelope — raw JSON only, no markdown fences, keep full Arabic SEO explanation inside summary_ar): {"schema_version":"${TYPED_HANDOFF_SCHEMA_VERSION}","slot_id":"${slotHint}","approved_title_ar":"العنوان النهائي المعتمد (<65 حرف)","youtube_tags":["8-14 وسم بحثي مصري مرتبط بالموضوع"],"youtube_hashtags":["#وسم1","#وسم2","#shorts"],"summary_ar":"حزمة الـ SEO والوصف الكاملة للعرض البشري"}.`;
  }
  if (r === 'AGT-05') {
    return `Output Contract (Typed Dual Envelope — raw JSON only, no markdown fences, keep full Arabic visual brief inside summary_ar): {"schema_version":"${TYPED_HANDOFF_SCHEMA_VERSION}","slot_id":"${slotHint}","palette":{"bg":"#RRGGBB","accent":"#RRGGBB","text":"#RRGGBB"},"text_position":"top|center|bottom","text_align":"right|center","show_ornament":false,"preferred_motion_mode":"creative_cinematic_motion_graphics|arabic_kinetic_typography|infographics|timelines|animated_diagrams|whiteboard_animation","thumbnail_hook_ar":"2-4 كلمات للغلاف","summary_ar":"مواصفة الغلاف والتكوين البصري الكاملة للعرض البشري"}.`;
  }
  return '';
}
