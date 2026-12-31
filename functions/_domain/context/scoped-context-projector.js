/**
 * P2Media Clean Architecture — OMEGA Context V2: Scoped Projection, Narrative Fingerprints,
 * Edge Int8 Quantization, Hybrid RRF Retrieval, Bi-Temporal Memory & Constrained Schemas
 * =========================================================================================
 * Pure Zero-I/O Domain Module (Fitness #2 compliant — ZERO DB, ZERO fetch, ZERO side effects).
 */

import { extractNormalizedArabicTokens } from '../analytics/competitor-scout-policies.js';

/**
 * Native Gemini OpenAPI 3.0 responseSchema for Khalid (AGT-14) per-slot critic review.
 * Forces separate per-slot guidance (`primary_guidance_ar` / `secondary_guidance_ar`) and
 * `banned_motifs[]` so slot 2 guidance is NEVER lost or truncated at 260 chars!
 * (Gemini v1beta subset: explicit types/properties/required, NO additionalProperties.)
 */
export const KHALID_CRITIC_RESPONSE_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    approved: { type: 'BOOLEAN' },
    primary_verdict: { type: 'STRING', enum: ['KEEP', 'REVISE'] },
    secondary_verdict: { type: 'STRING', enum: ['KEEP', 'REVISE'] },
    critique_ar: { type: 'STRING' },
    primary_guidance_ar: { type: 'STRING' },
    secondary_guidance_ar: { type: 'STRING' },
    banned_motifs: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    revision_guidance_ar: { type: 'STRING' },
  },
  required: [
    'approved',
    'primary_verdict',
    'secondary_verdict',
    'critique_ar',
    'primary_guidance_ar',
    'secondary_guidance_ar',
    'banned_motifs',
  ],
});

/**
 * Trim a single leaf prose string cleanly on a word boundary (NEVER slices JSON syntax!).
 */
export function trimLeafTextCleanly(raw, maxLen = 280) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length <= maxLen) return s;
  const hard = s.slice(0, Math.max(12, maxLen - 1));
  const lastSpace = hard.lastIndexOf(' ');
  const clean = lastSpace > Math.floor(maxLen * 0.55) ? hard.slice(0, lastSpace) : hard;
  return `${clean.trim()}…`;
}

/**
 * Recursively project any context object/array into a clean, ALWAYS-VALID compact JSON string
 * without EVER doing blind `JSON.stringify(x).slice(0, N)`!
 * Drops whole trailing array items or low-priority fields cleanly to fit `maxChars`.
 */
export function projectScopedContext(input, {
  maxChars = 1600,
  maxArrayItems = 4,
  maxLeafChars = 240,
  maxDepth = 4,
} = {}) {
  const budget = Math.max(160, Number(maxChars) || 1600);

  const pruneValue = (val, depth, arrLimit, leafLimit) => {
    if (val === null || val === undefined) return undefined;
    if (typeof val === 'boolean' || typeof val === 'number') return val;
    if (typeof val === 'string') {
      const t = trimLeafTextCleanly(val, leafLimit);
      return t || undefined;
    }
    if (depth >= maxDepth) {
      if (Array.isArray(val)) return val.length ? `[${val.length} items]` : undefined;
      return undefined;
    }
    if (Array.isArray(val)) {
      const out = [];
      for (const item of val.slice(0, arrLimit)) {
        const cleaned = pruneValue(item, depth + 1, Math.max(2, arrLimit - 1), Math.max(80, Math.floor(leafLimit * 0.8)));
        if (cleaned !== undefined) out.push(cleaned);
      }
      return out.length ? out : undefined;
    }
    if (typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        const cleaned = pruneValue(v, depth + 1, arrLimit, leafLimit);
        if (cleaned !== undefined) out[k] = cleaned;
      }
      return Object.keys(out).length ? out : undefined;
    }
    return undefined;
  };

  // Progressive item-level & leaf-level compaction (never cuts JSON mid-syntax!)
  const passes = [
    { arr: maxArrayItems, leaf: maxLeafChars },
    { arr: Math.max(2, Math.floor(maxArrayItems * 0.6)), leaf: Math.max(120, Math.floor(maxLeafChars * 0.65)) },
    { arr: 2, leaf: 96 },
    { arr: 1, leaf: 64 },
  ];

  let bestObj = {};
  for (const pass of passes) {
    const projected = pruneValue(input, 0, pass.arr, pass.leaf);
    if (!projected || typeof projected !== 'object') return '{}';
    const serialized = JSON.stringify(projected);
    if (serialized.length <= budget) return serialized;
    bestObj = projected;
  }

  // Final deterministic whole-key drop (never breaks JSON!)
  if (Array.isArray(bestObj)) {
    const arr = [...bestObj];
    while (arr.length > 0 && JSON.stringify(arr).length > budget) arr.pop();
    return JSON.stringify(arr);
  }
  const entries = Object.entries(bestObj);
  const kept = {};
  for (const [k, v] of entries) {
    const candidate = { ...kept, [k]: v };
    if (JSON.stringify(candidate).length <= budget) {
      kept[k] = v;
    }
  }
  return JSON.stringify(kept);
}

// Generic high-frequency niche words stripped from Narrative Fingerprint so same-niche Arabic Shorts
// NEVER false-positive on dense vector similarity!
const CHANNEL_GENERIC_STOP_TOKENS = new Set([
  'طمأنينه', 'طمانينه', 'مساحه', 'الرزق', 'رزق', 'صبر', 'الصبر', 'قلب', 'قلبك', 'ربنا', 'الله',
  'حياه', 'حياتك', 'الانسان', 'انسان', 'النفس', 'نفسك', 'قصه', 'حكايه', 'موقف', 'درس', 'عبره',
  'بكره', 'اليوم', 'الناس', 'خير', 'بركه', 'سكينه', 'راحه', 'نفسيه', 'ايماني', 'اسلامي',
]);

/**
 * Extract an atomic 4-field Narrative Fingerprint (`setting`, `protagonist`, `trigger_event`, `moral_axis`)
 * plus a concrete, channel-stopword-stripped `canonical_text` for hybrid semantic deduplication.
 */
export function buildNarrativeFingerprint(item = {}) {
  const obj = item && typeof item === 'object' ? item : { title_ar: String(item || '') };
  const explicitFp = obj.narrative_fingerprint || obj.script?.narrative_fingerprint || null;
  const title = String(obj.title_ar || obj.title || '').trim();
  const topic = String(obj.topic_ar || obj.script?.topic_ar || obj.topic || '').trim();
  const hook = String(obj.hook_ar || obj.script?.hook_ar || '').trim();
  const firstScene = Array.isArray(obj.script?.scenes) && obj.script.scenes[0]
    ? String(obj.script.scenes[0].voiceover || obj.script.scenes[0].on_screen_title_ar || '').trim()
    : '';

  const setting = trimLeafTextCleanly(explicitFp?.setting || '', 80);
  const protagonist = trimLeafTextCleanly(explicitFp?.protagonist || '', 80);
  const triggerEvent = trimLeafTextCleanly(explicitFp?.trigger_event || hook || firstScene, 120);
  const moralAxis = trimLeafTextCleanly(explicitFp?.moral_axis || topic, 100);

  const rawCombined = [setting, protagonist, triggerEvent, title, topic].filter(Boolean).join(' ');
  const concreteTokens = extractNormalizedArabicTokens(rawCombined)
    .filter((tok) => !CHANNEL_GENERIC_STOP_TOKENS.has(tok));
  // Also preserve meaningful English tokens (>= 3 chars) for English channels
  const latinTokens = [...new Set(
    (rawCombined.toLowerCase().match(/[a-z]{3,}/g) || [])
      .filter((w) => !['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'about', 'shorts', 'story'].includes(w)),
  )];

  const canonicalText = [...concreteTokens, ...latinTokens].slice(0, 28).join(' ')
    || trimLeafTextCleanly(`${title} ${topic}`.trim(), 160);

  return {
    setting,
    protagonist,
    trigger_event: triggerEvent,
    moral_axis: moralAxis,
    concrete_tokens: [...concreteTokens, ...latinTokens].slice(0, 28),
    canonical_text: canonicalText,
  };
}

/**
 * Matryoshka + Int8 Quantization: compresses a 1024-float neural embedding (~8 KB JSON)
 * into a 256-dim Int8 Base64 vector (~344 bytes — 23x smaller in D1, 15x faster in Worker CPU).
 */
export function quantizeEmbeddingToInt8Base64(floatVec, targetDims = 256) {
  if (!Array.isArray(floatVec) || floatVec.length === 0) return '';
  const dims = Math.min(floatVec.length, Math.max(16, Number(targetDims) || 256));
  const slice = floatVec.slice(0, dims);
  let normSq = 0;
  for (let i = 0; i < dims; i += 1) {
    const v = Number(slice[i]) || 0;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq) || 1;
  const bytes = new Uint8Array(dims);
  let maxAbs = 0;
  const unit = new Float32Array(dims);
  for (let i = 0; i < dims; i += 1) {
    const u = (Number(slice[i]) || 0) / norm;
    unit[i] = u;
    const a = Math.abs(u);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs > 0 ? (127 / maxAbs) : 1;
  for (let i = 0; i < dims; i += 1) {
    const q = Math.max(-127, Math.min(127, Math.round(unit[i] * scale)));
    bytes[i] = q & 0xff;
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function dequantizeInt8Base64(b64 = '') {
  const s = String(b64 || '').trim();
  if (!s) return null;
  try {
    const bin = atob(s);
    const out = new Int8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      const byte = bin.charCodeAt(i);
      out[i] = byte > 127 ? byte - 256 : byte;
    }
    return out;
  } catch {
    return null;
  }
}

export function cosineInt8Quantized(b64A = '', b64B = '') {
  const a = dequantizeInt8Base64(b64A);
  const b = dequantizeInt8Base64(b64B);
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let nA = 0;
  let nB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    nA += va * va;
    nB += vb * vb;
  }
  const denom = Math.sqrt(nA) * Math.sqrt(nB);
  return denom > 0 ? Number((dot / denom).toFixed(4)) : 0;
}

/**
 * Anthropic Contextual Retrieval Hybrid Reciprocal Rank Fusion (BM25/Lexical + Int8 Neural Cosine).
 * Returns top-K genuine semantic suspects without blind cosine false positives!
 */
export function computeHybridRrfRank({
  queryText = '',
  queryVectorB64 = '',
  candidates = [],
  topK = 3,
  rrfK = 60,
} = {}) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (!list.length) return [];
  const qFp = buildNarrativeFingerprint({ title_ar: queryText });
  const qSet = new Set(qFp.concrete_tokens);

  const scored = list.map((cand, idx) => {
    const cText = String(cand?.canonical_text || cand?.title_ar || cand?.text || '').trim();
    const cFp = buildNarrativeFingerprint({ title_ar: cText, topic_ar: cand?.topic_ar || '' });
    const cSet = new Set(cFp.concrete_tokens);
    const shared = [...qSet].filter((t) => cSet.has(t));
    const lexicalScore = qSet.size && cSet.size
      ? Number((shared.length / Math.sqrt(qSet.size * cSet.size)).toFixed(4))
      : 0;
    const vectorScore = (queryVectorB64 && cand?.vector_b64)
      ? Math.max(0, cosineInt8Quantized(queryVectorB64, cand.vector_b64))
      : 0;
    return {
      idx,
      candidate: cand,
      shared_tokens: shared,
      lexical_score: lexicalScore,
      vector_score: vectorScore,
    };
  });

  const byLex = [...scored].sort((a, b) => b.lexical_score - a.lexical_score);
  const byVec = [...scored].sort((a, b) => b.vector_score - a.vector_score);
  const lexRank = new Map(byLex.map((s, i) => [s.idx, i + 1]));
  const vecRank = new Map(byVec.map((s, i) => [s.idx, i + 1]));

  const hasVectorSignal = Boolean(queryVectorB64) && scored.some((s) => s.vector_score > 0);
  const fused = scored.map((s) => {
    const lexPart = s.lexical_score > 0 ? (1 / (rrfK + lexRank.get(s.idx))) : 0;
    const vecPart = (hasVectorSignal && s.vector_score >= 0.45) ? (1 / (rrfK + vecRank.get(s.idx))) : 0;
    const rrfScore = Number((lexPart + vecPart).toFixed(6));
    return { ...s, rrf_score: rrfScore };
  });

  return fused
    .filter((s) => s.lexical_score >= 0.2 || s.vector_score >= 0.72 || s.shared_tokens.length >= 2)
    .sort((a, b) => b.rrf_score - a.rrf_score || b.vector_score - a.vector_score || b.lexical_score - a.lexical_score)
    .slice(0, Math.max(1, topK));
}

/**
 * Zep/Graphiti + Letta Tiered Bi-Temporal Core Memory Filter.
 * Drops superseded/expired/contradicted rules and selects at most `maxRules` whole active rules
 * (NEVER cuts a rule mid-sentence!).
 */
export function filterActiveBiTemporalLessons(rows = [], { maxRules = 8, nowIso = '' } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const supersededIds = new Set();
  for (const r of list) {
    if (r?.contradicts_id) supersededIds.add(String(r.contradicts_id));
    if (r?.supersedes_id) supersededIds.add(String(r.supersedes_id));
  }

  const active = [];
  const seenKeys = new Set();
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id || '').trim();
    if (id && supersededIds.has(id)) continue;
    if (r.superseded_by) continue;
    if (Number(r.quarantined) === 1) continue;
    if (r.expires_at && Number.isFinite(Date.parse(r.expires_at)) && Date.parse(r.expires_at) <= nowMs) continue;

    // Deduplicate same topic_key keeping newest/highest-confidence entry first
    const topicKey = String(r.topic_key || '').trim().toLowerCase();
    if (topicKey) {
      if (seenKeys.has(topicKey)) continue;
      seenKeys.add(topicKey);
    }
    active.push(r);
    if (active.length >= maxRules) break;
  }
  return active;
}

// Generic discourse/temporal/invocation fillers excluded when comparing concrete physical props/settings
// between two episodes scheduled on the EXACT SAME DAY.
const SAME_DAY_DISCOURSE_FILLERS = new Set([
  'ثانيه', 'ثواني', 'دقيقه', 'ساعه', 'ساعات', 'يوم', 'ايام', 'سنه', 'سنين', 'زمان', 'بدري', 'متاخر',
  'واحد', 'واحده', 'اول', 'اخر', 'تاني', 'مره', 'مرات', 'كتير', 'قليل', 'صغير', 'صغيره', 'كبير', 'كبيره',
  'حقيقه', 'حياه', 'يومي', 'يوميه', 'شغل', 'شغلنا', 'حياتنا', 'ناس', 'انسان', 'نفس', 'نفسي', 'نفسنا',
  'حاجات', 'حاجه', 'طريق', 'لحظه', 'دايما', 'احيانا', 'ممكن', 'عشان', 'فاكرين', 'محدش', 'شايف', 'باين',
  'اللهم', 'صلي', 'وسلم', 'سيدنا', 'نبينا', 'محمد', 'الله', 'عليه', 'ربنا', 'خير', 'باب', 'حساب', 'حساباتي',
  'معني', 'كتاب', 'سؤال', 'جواب', 'اختبار', 'نتيجه', 'بدايه', 'نهايه', 'قوي', 'قويه', 'بسيط', 'بسيطه',
  'غير', 'كنت', 'كانوا', 'نكون', 'يكون', 'تكون', 'بقي', 'بقيت', 'بقت', 'لسه', 'خلاص', 'فعلا', 'والله',
  'عايز', 'عايزه', 'محتاج', 'محتاجه', 'لازم', 'اكتر', 'اقل', 'احسن', 'افضل', 'انفع', 'اصعب', 'اسهل',
  'طلع', 'طلعت', 'نزل', 'نزلت', 'دخل', 'دخلت', 'خرج', 'خرجت', 'قالي', 'قالت', 'قال', 'اقول', 'بقول',
  'بيقول', 'بيقولي', 'سمع', 'اسمع', 'سمعت', 'لقيت', 'لقيتها', 'الاقي', 'خلي', 'خلتني', 'تخلي',
  'منه', 'منها', 'منك', 'مني', 'معاه', 'معاها', 'معاك', 'معايا', 'عنده', 'عندها', 'عندك', 'عندي',
  'فوق', 'تحت', 'جوه', 'بره', 'وسط', 'نص', 'طول', 'قدام', 'ورا', 'جنب', 'حول', 'بدل', 'بسبب', 'سبب',
  'عمر', 'عمري', 'عمره', 'كلها', 'كله', 'بعض', 'حتي', 'كمان', 'برضه', 'اصلا', 'فجاه', 'بسرعه', 'بهدوء',
  'غلط', 'غلظه', 'غلطه', 'خطا', 'صح', 'مقصود', 'متوقع', 'يكشف', 'تكشف', 'علمتني', 'علمني', 'قالهالي',
  'تلاوه', 'خاشعه', 'قران', 'ايه', 'ايات', 'تفكير', 'دماغك', 'بالليل', 'النوم', 'كفايه', 'وعدك',
  'seconds', 'second', 'minute', 'moment', 'people', 'person', 'always', 'never', 'every', 'thing', 'things',
]);

function normalizeAxisStem(word = '') {
  let w = String(word || '').trim();
  // Unify common Arabic comparative elative "أرزق -> رزق", "أصدق -> صدق"
  if (w.length === 4 && w.startsWith('ا')) {
    const stripped = w.slice(1);
    if (['رزق', 'صدق', 'نفع', 'قرب', 'حفظ', 'ستر'].includes(stripped)) return stripped;
  }
  return w;
}

function extractOpeningWorldTokens(ep = {}) {
  const obj = ep && typeof ep === 'object' ? ep : {};
  const script = obj.script && typeof obj.script === 'object' ? obj.script : obj;
  const nonRecitationScenes = (Array.isArray(script.scenes) ? script.scenes : [])
    .filter((s) => !s?.is_quran_recitation && s?.scene_role !== 'verified_quran_ayah')
    .slice(0, 2);
  const sceneText = nonRecitationScenes
    .map((s) => String(s?.voiceover || ''))
    .join(' ');
  const fullOpening = `${obj.title_ar || ''} ${obj.topic_ar || script.topic_ar || ''} ${obj.hook_ar || script.hook_ar || ''} ${sceneText}`;
  const titleOnly = `${obj.title_ar || ''} ${obj.topic_ar || script.topic_ar || ''}`;

  const rawAr = extractNormalizedArabicTokens(fullOpening);
  const rawEn = (fullOpening.toLowerCase().match(/[a-z]{4,}/g) || [])
    .filter((w) => !['shorts', 'short', 'story', 'video', 'about', 'with', 'from', 'that', 'this'].includes(w));

  const concreteWorldTokens = [...new Set([...rawAr, ...rawEn])]
    .filter((t) => !CHANNEL_GENERIC_STOP_TOKENS.has(t) && !SAME_DAY_DISCOURSE_FILLERS.has(t));

  const titleStems = [...new Set(extractNormalizedArabicTokens(titleOnly).map(normalizeAxisStem))];
  return {
    concreteWorldTokens,
    titleStems,
  };
}

/**
 * Senior Pure-Domain Same-Day Sibling World & Prop Collision Detector (Zero Hardcoded Word Bans).
 * Catches when `primary` and `secondary` on the SAME day reuse the same physical prop/setting/metaphor
 * in their title, hook, or first 2 scenes (e.g. both opening on «قطعة الخشب» + «الرزق/أرزق»),
 * even if their abstract topic descriptions were phrased differently!
 */
export function detectSameDaySiblingWorldCollision(candidateEpisode = {}, siblingEpisode = {}) {
  const cand = extractOpeningWorldTokens(candidateEpisode);
  const sib = extractOpeningWorldTokens(siblingEpisode);
  if (!cand.concreteWorldTokens.length || !sib.concreteWorldTokens.length) {
    return { collided: false, reasons: [], shared_world_tokens: [], sibling_concrete_props: sib.concreteWorldTokens.slice(0, 8) };
  }

  const sibWorldSet = new Set(sib.concreteWorldTokens);
  const sharedWorld = cand.concreteWorldTokens.filter((t) => sibWorldSet.has(t));

  const sibTitleSet = new Set(sib.titleStems);
  const sharedTitleAxis = cand.titleStems.filter((t) => sibTitleSet.has(t) && !SAME_DAY_DISCOURSE_FILLERS.has(t));

  const reasons = [];
  if (sharedWorld.length >= 2) {
    reasons.push(`DUPLICATE_SIBLING_OPENING_PROP_OR_WORLD:${sharedWorld.slice(0, 4).join('+')}`);
  } else if (sharedWorld.length >= 1 && sharedTitleAxis.length >= 1) {
    reasons.push(`DUPLICATE_SIBLING_AXIS_AND_PROP:${sharedTitleAxis[0]}+${sharedWorld[0]}`);
  }

  return {
    collided: reasons.length > 0,
    reasons,
    shared_world_tokens: sharedWorld,
    shared_title_axes: sharedTitleAxis,
    sibling_concrete_props: sib.concreteWorldTokens.slice(0, 8),
  };
}
