/**
 * P2Media Clean Architecture — Long-Form progress rules (Pure Domain, zero I/O)
 * =============================================================================
 * A long episode is written in several model calls spread over several scheduler ticks. These rules decide when the
 * next call may start, which saved work survives to the next day, and how a rejected draft becomes a new revision.
 */

// A writer call needs its free route, the 25s paid window and one backup to fit before the request is cut.
export const LONGFORM_STEP_MIN_MS = 60000;
export const LONGFORM_MAX_TARGETED_REVISIONS = 2;
// One writer step can use the model list, its receipt checks and both failover routes.
const LONGFORM_STEP_MIN_CALLS = 10;
export const MAX_LONGFORM_REMAKES_PER_DAY = 3;
const CARRY_OVER_MAX_DAYS = 3;
const STALE_CLAIM_MS = 5 * 60 * 1000;
const RESUMABLE = new Set(['RETRYABLE_ERROR', 'RETRYABLE_TIMEOUT', 'FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK', 'IN_PROGRESS']);

/** The day's own run, or the n-th one the Founder asked for after it. */
export const longformReleaseKey = (channelId, day, remake = 0) => `studio-longform-release:${channelId}:${day}:daily${remake ? `:r${remake}` : ''}`;

/** The first call of a request always runs, so a request that starts slowly still moves the episode forward. */
export function shouldYieldLongformStep({ remainingMs = Infinity, callsLeft = Infinity, stepsDone = 0 } = {}) {
  return stepsDone > 0 && (remainingMs < LONGFORM_STEP_MIN_MS || callsLeft < LONGFORM_STEP_MIN_CALLS);
}

const usable = (draft) => Array.isArray(draft?.script?.scenes) && draft.script.scenes.length >= 5;

/** Saved work of the latest earlier day, or null. Released, rejected and held episodes never come back. */
export function carryOverLongformProgress(row, { today = '', nowMs = Date.now() } = {}) {
  if (!row || !RESUMABLE.has(row.status)) return null;
  const day = /:(\d{4}-\d{2}-\d{2}):daily(?::r\d)?$/.exec(String(row.idempotency_key || ''))?.[1];
  const age = (Date.parse(today) - Date.parse(day)) / 86400000;
  if (!(age >= 1 && age <= CARRY_OVER_MAX_DAYS)) return null;
  if (row.status === 'IN_PROGRESS' && !(nowMs - Date.parse(row.updated_at) > STALE_CLAIM_MS)) return null;
  let saved;
  try { saved = JSON.parse(row.response_json); } catch { return null; }
  if (!saved || saved.episode_id || saved.error?.terminal || saved.code === 'HARD_HOLD') return null;
  if (!saved.mini_council?.approved) return null;
  const kept = {};
  for (const key of ['mini_council', 'wave_2a_checkpoint', 'script_checkpoint', 'draft_checkpoint', 'revision_base', 'revision_round', 'notes']) {
    if (saved[key]) kept[key] = saved[key];
  }
  return { ...kept, carried_from: day };
}

/** What the next revision starts from after a rejection. Null means the chapters have to be written again. */
export function nextRevisionBase(draft, reasons, previousRound = 0) {
  const round = Number(previousRound || 0) + 1;
  const notes = (Array.isArray(reasons) ? reasons : []).map((r) => String(r || '').trim()).filter(Boolean);
  return usable(draft) && notes.length && round <= LONGFORM_MAX_TARGETED_REVISIONS ? { draft, reasons: notes, round } : null;
}

const TOP_FIELDS = ['title_ar', 'hook_ar', 'description_ar', 'pinned_comment_ar'];

/** Applies only what the writer changed. Untouched chapters stay word for word; no change means no new revision. */
export function applyTargetedRevision(base, patch) {
  if (!usable(base?.draft) || !patch || typeof patch !== 'object') return { ok: false, draft: null, changed: [] };
  const draft = structuredClone(base.draft);
  const changed = [];
  const set = (target, key, value, label) => {
    if (value === undefined || JSON.stringify(target[key]) === JSON.stringify(value)) return;
    target[key] = value;
    changed.push(label);
  };
  for (const key of TOP_FIELDS) if (String(patch[key] || '').trim()) set(draft, key, String(patch[key]).trim(), key);
  for (const edit of Array.isArray(patch.chapters) ? patch.chapters : []) {
    const scene = draft.script.scenes[Number(edit?.chapter) - 1];
    if (!scene) continue;
    for (const [key, value] of Object.entries(edit)) {
      if (key === 'chapter' || value === null || (key === 'voiceover' && !String(value).trim())) continue;
      set(scene, key, value, `${edit.chapter}.${key}`);
    }
  }
  return { ok: changed.length > 0, draft: changed.length ? draft : null, changed };
}

/** The Studio captions every line from the spoken text, so an identical copy only costs writing time and review room. */
export function dropSpokenSubtitleCopies(scenes) {
  const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim();
  return scenes.map((scene) => {
    if (!scene || !norm(scene.voiceover) || norm(scene.on_screen_subtitle_ar) !== norm(scene.voiceover)) return scene;
    const { on_screen_subtitle_ar: _copy, ...rest } = scene;
    return rest;
  });
}
