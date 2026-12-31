/**
 * P2Media Clean Architecture — Dynamic Studio Engine Catalog (Pure Domain, Zero-I/O)
 * ==================================================================================
 * Single pure-domain catalog mirroring `studio/engines/registry.py` + merging any
 * dynamic per-channel engines declared in `character_bible_json.registered_engines`.
 *
 * Whenever a new engine is added to `studio/engines/` + this catalog (or a channel's
 * `character_bible_json.registered_engines`), ALL autonomous employees (Kareem AGT-01,
 * Nour AGT-04, Yara AGT-05, Malek AGT-15) automatically discover its capabilities,
 * supported formats (`short` / `long`), and scene parameters — with 100% creative
 * freedom and ZERO prompt rewriting!
 *
 * ZERO I/O: Never imports D1, fetch, _application/*, _infrastructure/*, or api/*.
 */

export const CANONICAL_STUDIO_ENGINE_CATALOG = Object.freeze([
  Object.freeze({
    engine_id: 'athar_cinema',
    aliases: Object.freeze(['engine_athar_cinema']),
    title_ar: 'محرك «أثَر» السينمائي C++17 (عمق 2.5D + خرائط تضاريس 3D + أشعة وسماء نجوم)',
    kind: 'python_video',
    cost_usd: 0,
    requires_gpu: false,
    supports_tamanina: true,
    supported_formats: Object.freeze(['short', 'long']),
    scene_params_hint_ar:
      'فعّله على المشهد أو الحلقة بـ `"visual_source": "athar_cinema"` أو `"custom_engine_id": "athar_cinema"` مع `"athar_fx"` (`god_rays | lantern_city | celestial_night | sanctuary_glow | sea_caustics | relief_map_turn | relief_map_route | clean_parallax`)، وللخرائط الجغرافية/التاريخية مرّر `"map_waypoints": ["نقطة1", "نقطة2", "نقطة3"]`، وفي الفيديوهات الطويلة مرّر `"sub_shots": [...]` لتعدد اللقطات فوق صوت الفصل الواحد.',
    best_for_ar:
      'السيرة والتاريخ والخرائط المتحركة 3D، القصص الوثائقية العميقة 5–10 دقائق (16:9)، والشورتس السينمائية الفخمة ذات العمق 2.5D والتايبوجرافي الذهبي اللامع.',
  }),
  Object.freeze({
    engine_id: 'modern_parallax_canvas',
    aliases: Object.freeze([]),
    title_ar: 'محرك الكاميرا السينمائية التفاعلية 2.5D (CSS/SVG)',
    kind: 'procedural_html',
    cost_usd: 0,
    requires_gpu: false,
    supports_tamanina: true,
    supported_formats: Object.freeze(['short', 'long']),
    scene_params_hint_ar:
      'فعّله بـ `"custom_engine_id": "modern_parallax_canvas"` مع صورة `flux_prompt_en` أو بدونها لحركة كاميرا CSS/SVG خفيفة.',
    best_for_ar: 'بطاقات الخواطر العصرية السريعة والتركيبات الهندسية الهادئة.',
  }),
]);

function safeParseObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const p = JSON.parse(String(raw));
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

/**
 * Lists all $0.00 studio plugin engines available for a given channel & episode format,
 * seamlessly merging built-in `CANONICAL_STUDIO_ENGINE_CATALOG` with any custom engines
 * registered dynamically in `character_bible_json.registered_engines`.
 */
export function listAvailableStudioEngines({
  channelId = 'tamanina_space',
  format = 'short',
  channelBible = null,
} = {}) {
  const cid = String(channelId || '').trim().toLowerCase();
  const fmt = String(format || 'short').trim().toLowerCase() === 'long' ? 'long' : 'short';
  const bible = safeParseObject(channelBible?.character_bible_json || channelBible);
  const customList = Array.isArray(bible?.registered_engines) ? bible.registered_engines : [];

  const byId = new Map();
  for (const eng of CANONICAL_STUDIO_ENGINE_CATALOG) {
    if (cid === 'tamanina_space' && !eng.supports_tamanina) continue;
    if (Array.isArray(eng.supported_formats) && !eng.supported_formats.includes(fmt)) continue;
    byId.set(eng.engine_id, eng);
  }
  for (const raw of customList) {
    if (!raw || typeof raw !== 'object') continue;
    const id = String(raw.engine_id || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{2,48}$/.test(id)) continue;
    if (Number(raw.cost_usd || 0) > 0) continue;
    if (cid === 'tamanina_space' && raw.supports_tamanina === false) continue;
    const fmts = Array.isArray(raw.supported_formats) && raw.supported_formats.length
      ? raw.supported_formats.map((f) => String(f).toLowerCase())
      : ['short', 'long'];
    if (!fmts.includes(fmt)) continue;
    byId.set(id, Object.freeze({
      engine_id: id,
      aliases: Object.freeze([]),
      title_ar: String(raw.title_ar || id).slice(0, 90),
      kind: String(raw.kind || 'hybrid').slice(0, 32),
      cost_usd: 0,
      requires_gpu: Boolean(raw.requires_gpu),
      supports_tamanina: raw.supports_tamanina !== false,
      supported_formats: Object.freeze(fmts),
      scene_params_hint_ar: String(raw.scene_params_hint_ar || `فعّله بـ "custom_engine_id": "${id}"`).slice(0, 260),
      best_for_ar: String(raw.best_for_ar || 'إخراج بصري حر حسب رؤية المخرج').slice(0, 180),
    }));
  }
  return [...byId.values()];
}

/**
 * Builds the non-coercive, capability-descriptive menu of all registered Studio engines
 * so employees freely pick the right engine per episode or per scene (Shorts OR Long-Form).
 */
export function buildDynamicEngineMenuDirective({
  channelId = 'tamanina_space',
  format = 'short',
  channelBible = null,
} = {}) {
  const engines = listAvailableStudioEngines({ channelId, format, channelBible });
  if (!engines.length) return '';
  const lines = [
    '  3) **سجل محركات الاستوديو الحرة (`studio/engines/` — اختيار حر 100% للمخرج مالك AGT-15 ويارا AGT-05 لكل مشهد أو للحلقة كاملة بـ $0.00):**',
    ...engines.map(
      (e) => `     - \`"${e.engine_id}"\` (${e.title_ar}): مثالي لـ ${e.best_for_ar} — ${e.scene_params_hint_ar}`,
    ),
  ];
  return lines.join('\n');
}
