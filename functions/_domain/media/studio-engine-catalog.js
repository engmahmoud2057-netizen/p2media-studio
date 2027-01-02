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
    title_ar: 'محرك «أثَر-أومني V3» السينمائي C++17 (مكوّنات قابلة للتركيب بحرية: لوحات 2.5D + خرائط ثنائية/أحادية 3D + مقارنات جزيئية + رموز + 7 كاميرات + 7 مؤثرات جوية)',
    kind: 'python_video',
    cost_usd: 0,
    requires_gpu: false,
    supports_tamanina: true,
    supported_formats: Object.freeze(['short', 'long']),
    scene_params_hint_ar:
      'اختيار حر بالكامل بدون قوالب ثابتة: فعّله بـ `"visual_source": "athar_cinema"` أو `"custom_engine_id": "athar_cinema"` واختر في كل مشهد/لقطة أي مكوّن (`shot_type`): (1) `"cinema_plate"` مع كاميرا `cam` (`push|pull|pan_left|pan_right|tilt_up|tilt_down|orbit`) ومؤثر `fx` (`none|rays|lanterns|stars|embers|rain|descent|sea_caustics`) ومصدر ضوء `light_x/light_y`، (2) `"map_duel"` خريطة تضاريس 3D بمسارين متلاقيين وبوصلة (`map: {point_a, point_b, meet, label_a, label_b, label_meet, label_dir, compass_deg, zoom_start, zoom_end}`) أو `"relief_map_turn|relief_map_route"` مع `map_waypoints`، (3) `"force_ratio"` إنفوجرافيك جزيئي متحرك لمقارنة أي رقمين (`force_ratio: {left_count, right_count, left_label, right_label, left_hex, right_hex}`)، (4) `"symbols"` رموز هندسية مضيئة (`shape`: `star|crescent|shield|drop` و`symbol_count`: `0..12`)، مع `hero_style` (`default|quran`) و`sub_shots` لتعدد اللقطات في الفيديو الطويل.',
    best_for_ar:
      'السيرة والتاريخ والخرائط المتحركة 3D (مسار واحد أو مسارين متلاقيين)، المقارنات العددية والإحصائية البصرية (`force_ratio`)، القصص الوثائقية 5–10 دقائق (16:9)، والشورتس السينمائية (9:16) بحرية كاملة في الكاميرا والطقس والرموز.',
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
  Object.freeze({
    engine_id: 'motion_director',
    aliases: Object.freeze([]),
    title_ar: 'محرك «مُخرج الموشن»: يارا تصمم المشهد كله بنفسها، تشوف معاينته، وتصلحه قبل الرندر',
    kind: 'python_video',
    cost_usd: 0,
    requires_gpu: false,
    supports_tamanina: true,
    supported_formats: Object.freeze(['short', 'long']),
    scene_params_hint_ar:
      'فعّله بـ `"visual_source": "motion_director"` مع `"motion_brief_ar"`: الصورة، وإيه اللي بيتحرك، وعند أنهي كلمة، وإيه يتسلّم للمشهد اللي بعده. من غير أي شكل أو لون جاهز. الحد 60 ثانية موشن في الحلقة. لا يستخدم لمشاهد التلاوة.',
    best_for_ar: 'تحويل معنى أو رقم أو استعارة لمشهد مرسوم يتحرك مع الكلام، لما مفيش كاميرا تقدر تصوّره.',
  }),
  Object.freeze({
    engine_id: 'story_world',
    aliases: Object.freeze([]),
    title_ar: 'محرك «عالم القصة» 3D: يارا تبني المكان نفسه وتصوّره بضوء حقيقي وكاميرا بتتحرك جواه',
    kind: 'python_video',
    cost_usd: 0,
    requires_gpu: false,
    supports_tamanina: true,
    supported_formats: Object.freeze(['short', 'long']),
    scene_params_hint_ar:
      'فعّله للقطة أو مشهد قصير بـ `"visual_source": "story_world"` مع `"story_world_brief_ar"`: المكان، وزمنه، والضوء جاي منين، والكاميرا بتكشف إيه في الآخر. أي مكان تتخيله: بحر، تلج، صحراء، غابة، غرفة، مدينة قديمة. اكتب معاه `stock_query_en` لأن اللقطة بتتقارن بلقطة حقيقية من غير ما الحكم يعرف مين مين، والأقوى بتدخل الحلقة. الوقت المتاح حوالي 10 ثواني في الشورت و14 في الطويل، فاختاره للحظة اللي تستاهله. من غير أشخاص ولا كائنات حية.',
    best_for_ar: 'مكان من التاريخ أو الخيال مفيش كاميرا وصلت له، لما الدخول جوه المكان نفسه هو القصة.',
  }),
]);

/** Every way the Studio can film a scene. The list starts at a different one each day, so none wins by standing first. */
export function rotateEngineChoices(day = '') {
  const offset = Math.floor(Date.parse(`${String(day).slice(0, 10)}T00:00:00Z`) / 86400000) || 0;
  const turn = (list) => list.map((_, i) => list[(i + offset) % list.length]);
  return {
    engines: turn(['engine_d_hybrid', 'flux_ai_scenic', 'motion_director', 'story_world', 'stock', 'engine_athar_cinema', 'modern_parallax_canvas', 'engine_c_motion_board']),
    sources: turn(['flux', 'motion_director', 'story_world', 'stock', 'athar_cinema', 'motion_board']),
  };
}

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
