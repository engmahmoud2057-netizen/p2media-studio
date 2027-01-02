/**
 * P2Media Clean Architecture — Shot list of a long chapter (Pure Domain, zero I/O)
 * ================================================================================
 * A chapter is about a minute of speech. It is filmed as a list of shots, each one starting on a word of the
 * approved narration. The team decides how many, what each shows and how it sounds; the only floor is that one
 * picture never stays on screen longer than MAX_HELD_WORDS of speech (about twenty seconds).
 */

export const MAX_HELD_WORDS = 45;
const MIN_SHOT_WORDS = 3;
const PICTURE_FIELDS = ['flux_prompt_en', 'stock_query_en', 'motion_brief_ar', 'story_world_brief_ar', 'custom_scene_html', 'custom_svg_art', 'force_ratio', 'map', 'map_duel', 'map_waypoints', 'symbols'];

const plain = (word) => String(word || '')
  .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu, '')
  .replace(/[أإآٱ]/gu, 'ا').replace(/ى/gu, 'ي').replace(/ة/gu, 'ه')
  .replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const wordsOf = (text) => String(text || '').trim().split(/\s+/u).filter(Boolean);

/** Where `start` is spoken at or after `from`; -1 when those words are not in the narration. */
function findStart(spoken, start, from) {
  const wanted = wordsOf(start).map(plain).filter(Boolean);
  if (!wanted.length) return -1;
  for (let i = from; i < spoken.length; i += 1) {
    let at = i;
    let matched = 0;
    while (at < spoken.length && matched < wanted.length && (spoken[at] === wanted[matched] || !spoken[at])) {
      if (spoken[at]) matched += 1;
      at += 1;
    }
    if (matched === wanted.length && spoken[i]) return i;
  }
  return -1;
}

/** Pins every shot to a word of the narration. `problems` names what the writer has to correct, in the writer's words. */
export function resolveShots(voiceover, shots) {
  const spoken = wordsOf(voiceover).map(plain);
  const problems = [];
  const placed = [];
  for (const [i, shot] of (Array.isArray(shots) ? shots : []).entries()) {
    if (!shot || typeof shot !== 'object') continue;
    if (!PICTURE_FIELDS.some((k) => (typeof shot[k] === 'string' ? shot[k].trim() : shot[k]))) {
      problems.push(`اللقطة ${i + 1} من غير صورة`);
      continue;
    }
    const last = placed.at(-1);
    const at = placed.length ? findStart(spoken, shot.from_ar, last.from_word + MIN_SHOT_WORDS) : 0;
    if (at < 0) {
      problems.push(`اللقطة ${i + 1}: «${String(shot.from_ar || '')}» مش موجودة في كلام الفصل بعد اللقطة اللي قبلها`);
      continue;
    }
    placed.push({ ...shot, from_word: at });
  }
  placed.forEach((shot, i) => {
    const held = (placed[i + 1]?.from_word ?? spoken.length) - shot.from_word;
    if (held > MAX_HELD_WORDS) problems.push(`لقطة «${shot.from_ar || 'البداية'}» واقفة ${held} كلمة على صورة واحدة؛ أقصى حاجة ${MAX_HELD_WORDS}`);
  });
  return { shots: placed, problems, ok: placed.length > 0 && problems.length === 0 };
}

const spokenChapter = (scene) => Boolean(scene && !scene.is_quran_recitation && wordsOf(scene.voiceover).length);

/** Chapters whose shots are missing or no longer fit the words, for example after a revision. */
export function chaptersWithoutShots(scenes) {
  return (Array.isArray(scenes) ? scenes : []).flatMap((scene, i) => (spokenChapter(scene) && !resolveShots(scene.voiceover, scene.shots).ok ? [i] : []));
}

/**
 * Puts the written shots into their chapters. A chapter that is not right yet keeps its best list so far and is
 * reported in `problems`, so it can be asked for again.
 */
export function applyShotReply(scenes, reply, asked) {
  const out = [...scenes];
  const problems = {};
  for (const index of asked) {
    const answer = (Array.isArray(reply?.chapters) ? reply.chapters : []).find((c) => Number(c?.chapter) === index + 1);
    const resolved = resolveShots(scenes[index].voiceover, answer?.shots);
    if (!resolved.ok) problems[index] = resolved.problems.length ? resolved.problems : ['مفيش لقطات وصلت للفصل ده'];
    if (!resolved.shots.length || (!resolved.ok && (scenes[index].shots || []).length >= resolved.shots.length)) continue;
    const opening = resolved.shots[0];
    // The chapter's own picture is its first shot, for every reader that only knows chapters.
    out[index] = {
      ...scenes[index],
      ...Object.fromEntries(['visual_source', 'flux_prompt_en', 'stock_query_en'].filter((k) => opening[k]).map((k) => [k, opening[k]])),
      ...Object.fromEntries(['sound_layers', 'sound_query_en', 'ambient_sound'].filter((k) => answer[k]).map((k) => [k, answer[k]])),
      shots: resolved.shots,
    };
  }
  return { scenes: out, problems };
}

/** Pictures already used, so that no later shot repeats one. */
export function usedPictures(scenes) {
  return [...new Set((Array.isArray(scenes) ? scenes : []).flatMap((s) => (s?.shots || []).map((x) => String(x.stock_query_en || x.flux_prompt_en || '').trim())).filter(Boolean))];
}

/** What a reviewer reads: every word, picture and named sound. The engine's numbers are left out; they are not content. */
export function episodeForReview(episode) {
  const layers = (part) => (Array.isArray(part?.sound_layers) ? { ...part, sound_layers: part.sound_layers.map((l) => l?.name || l?.kind).filter(Boolean) } : part);
  if (!episode?.script?.scenes?.some((s) => s?.shots || s?.sound_layers)) return episode;
  return {
    ...episode,
    script: {
      ...episode.script,
      scenes: episode.script.scenes.map((scene) => {
        const out = layers(scene);
        return Array.isArray(out?.shots) ? { ...out, flux_prompt_en: undefined, stock_query_en: undefined, shots: out.shots.map(({ from_word: _w, camera_motion: _c, ...shot }) => layers(shot)) } : out;
      }),
    },
  };
}
