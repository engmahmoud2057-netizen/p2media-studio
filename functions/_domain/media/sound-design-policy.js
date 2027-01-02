/**
 * P2Media Clean Architecture — Open sound design (Pure Domain, zero I/O)
 * ======================================================================
 * Fares writes any sound from how it is made in nature; `studio/sound_recipe.py` performs it as written.
 * The engine adds no sound of its own. What it refused last time comes back to the writer with its reason.
 */

/** How a sound is written. One text for Shorts and long episodes, so both teams have the same freedom. */
export function buildSoundDesignDirective() {
  return `**الصوت المفتوح (فارس AGT-06):** اكتب أي صوت في الدنيا بالطبقات اللي بتصنعه في \`sound_layers\`، والاستوديو ينفّذه زي ما اتكتب. غمّض عينك: واقف فين؟ إيه القريب وإيه البعيد؟ إيه اللي بيتحرك؟ وإمتى السكوت أقوى؟
أنواع الطبقات: \`noise\` هواء أو موج أو نار أو زحمة بعيدة (low_hz, high_hz، ولو بيتحرك to_low_hz و to_high_hz، وهبّات gust_every_sec و gust_depth من 0 إلى 1) | \`grains\` حبّات متفرقة زي مطر أو حصى أو طقطقة (per_sec, low_hz, high_hz, grain_ms) | \`hit\` خبطة خشب أو معدن أو حجر أو خطوة (modes_hz قائمة ترددات الجسم، ring_ms, click من 0 إلى 1، و at_sec رقم أو قائمة، أو every_sec مع jitter) | \`call\` نداء قصير زي طائر أو صرير باب (from_hz, to_hz, ms, rough من 0 إلى 1، و at_sec أو every_sec).
لأي طبقة: name, at_sec, seconds, fade_in, fade_out, gain_db (قريب -12، خلفية -24، بالكاد مسموع -34), pan و pan_to من -1 إلى 1، distance من 0 إلى 1، room من 0 إلى 1 و room_sec لصدى المكان.
مثال للكتابة بس، مش للنسخ: [{"name":"موج بعيد","kind":"noise","low_hz":60,"high_hz":700,"gust_every_sec":7,"gust_depth":0.7,"gain_db":-24,"distance":0.6},{"name":"حبل بيشد","kind":"call","from_hz":320,"to_hz":240,"ms":260,"rough":0.8,"at_sec":[2.5],"gain_db":-18}]
التسجيل الحقيقي لو موجود أقوى من أي تركيب: \`sound_query_en\` من كلمتين لخمسة. ممنوع الموسيقى والنغمات والإيقاع.`;
}

const parse = (raw) => {
  if (raw && typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw || '')) || {}; } catch { return {}; }
};

/** What the last episodes sounded like, how long people stayed, and what the engine could not perform. */
export function recallSoundDesign(rows, { limit = 4 } = {}) {
  const lines = [];
  const refused = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const scenes = parse(row?.script_json).scenes;
    for (const entry of parse(row?.qa_report_json).sound_design || []) for (const problem of entry?.refused || []) refused.add(String(problem));
    if (lines.length >= limit || !Array.isArray(scenes)) continue;
    const heard = new Set();
    for (const part of scenes.flatMap((s) => [s, ...(Array.isArray(s?.shots) ? s.shots : [])])) {
      for (const layer of Array.isArray(part?.sound_layers) ? part.sound_layers : []) if (layer?.name) heard.add(String(layer.name));
      const ready = String(part?.ambient_sound || '').trim();
      if (ready && ready !== 'none') heard.add(ready);
    }
    if (!heard.size) continue;
    const kept = Number(row.avg_pct_viewed);
    lines.push(`«${row.title_ar}»: ${[...heard].slice(0, 8).join('، ')} — ${kept > 0 ? `الناس كمّلت ${Math.round(kept)}٪ من الفيديو` : 'لسه متقاسش'}`);
  }
  return [
    lines.length ? `أصوات آخر الحلقات ونتيجتها (رقم المشاهدة بتأثر فيه حاجات تانية غير الصوت):\n- ${lines.join('\n- ')}` : '',
    refused.size ? `طبقات المحرك مقدرش ينفّذها قبل كده:\n- ${[...refused].slice(0, 6).join('\n- ')}` : '',
  ].filter(Boolean).join('\n');
}
