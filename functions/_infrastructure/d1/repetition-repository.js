/**
 * P2Media Clean Architecture — 14d/30d Repetition History Repository (Infrastructure / D1)
 * ========================================================================================
 * Reads scoped recent verses, surahs, topics, and published titles from D1.
 */

import { cairoNow } from '../../_creator-core.js';
import { versePolicy } from '../../_studio-remediation.js';
import { extractSurahNumber, normalizeVerseRef } from '../../_domain/media/repetition-and-scripture-policy.js';

export async function loadRecent14DayTopicsAndVerses(
  db,
  channelId,
  nowCairoDate = cairoNow().date,
  { excludeMeetingId = null, excludeEpisodeId = null, forEpisodeRelease = false } = {},
) {
  const enabled = versePolicy(channelId) === 'OPTIONAL';
  const verses30d = new Set();
  const verses14d = new Set();
  const surahs14d = new Set();
  const topics = [];
  const last5PublishedTitles = [];
  if (!db) {
    return {
      verse_policy: versePolicy(channelId),
      verses: [],
      verses_30d: [],
      verses_14d: [],
      surahs_14d: [],
      topics: [],
      last_5_published_titles: [],
    };
  }

  const baseMs = Date.parse(`${String(nowCairoDate || '').slice(0, 10)}T00:00:00Z`);
  const cutoff14d = Number.isFinite(baseMs)
    ? new Date(baseMs - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : '2000-01-01';
  const cutoff30d = Number.isFinite(baseMs)
    ? new Date(baseMs - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : '2000-01-01';

  const [mtgRows, epRows, pubRows] = await Promise.all([
    db.prepare(
      `SELECT id, decision_json, meeting_date, created_at FROM creator_meetings
       WHERE channel_id = ? AND (meeting_date >= ? OR created_at >= ?)
       ORDER BY created_at DESC`
    ).bind(channelId, cutoff30d, cutoff30d).all(),
    db.prepare(
      `SELECT id,title_ar, script_json, publish_status, created_at FROM creator_episodes
       WHERE channel_id = ? AND created_at >= ?
         AND publish_status != 'cancelled'
         AND publish_status NOT LIKE 'archived%'
         AND publish_status NOT IN ('qa_exhausted_escalated','evergreen_reserved')
       ORDER BY created_at DESC`
    ).bind(channelId, cutoff30d).all(),
    db.prepare(
      `SELECT title_ar FROM creator_episodes
       WHERE channel_id = ? AND publish_status = 'published_youtube_verified'
       ORDER BY created_at DESC LIMIT 5`
    ).bind(channelId).all().catch(() => ({ results: [] })),
  ]);

  for (const r of (pubRows?.results || [])) {
    if (r?.title_ar) last5PublishedTitles.push(String(r.title_ar).trim());
  }

  for (const m of (mtgRows?.results || [])) {
    if (excludeMeetingId && m.id === excludeMeetingId) continue;
    const day = String(m.meeting_date || m.created_at || '').slice(0, 10);
    const recent = !day || day >= cutoff14d;
    const dec = (() => { try { return JSON.parse(m.decision_json || '{}'); } catch { return {}; } })();
    for (const slot of [dec.today_primary_slot, dec.today_secondary_slot]) {
      if (!slot || typeof slot !== 'object') continue;
      const v = enabled && slot.verse_mode !== 'REFLECTION_ONLY' && normalizeVerseRef(slot.surah_ayah_ref || '');
      if (v) {
        verses30d.add(v);
        if (!recent) continue;
        verses14d.add(v);
        const s = extractSurahNumber(v);
        if (s) surahs14d.add(s);
      }
      if (!recent) continue;
      if (slot.topic_ar) topics.push(String(slot.topic_ar).trim());
      if (slot.hook_ar) topics.push(String(slot.hook_ar).trim());
    }
  }

  const releasedBuffer = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").bind('evergreen_reserve').first()
    ? await db.prepare(`SELECT e.id,e.title_ar,e.script_json,r.consumed_at AS created_at FROM evergreen_reserve r
        JOIN creator_episodes e ON e.channel_id=r.channel_id AND e.id=r.episode_id
        WHERE r.channel_id=? AND r.status='CONSUMED' AND r.consumed_at>=?`).bind(channelId, cutoff30d).all()
    : null;
  for (const e of [...(epRows?.results || []), ...(releasedBuffer?.results || [])]) {
    if (excludeEpisodeId && e.id === excludeEpisodeId) continue;
    const createdDay = String(e.created_at || '').slice(0, 10);
    const within14d = !createdDay || createdDay >= cutoff14d;
    if (within14d && e.title_ar) topics.push(String(e.title_ar).trim());
    const sc = (() => { try { return JSON.parse(e.script_json || '{}'); } catch { return {}; } })();
    const scenes = Array.isArray(sc.scenes) ? sc.scenes : [];
    const qScene = scenes.find((s) => s && (s.is_quran_recitation || s.surah_ayah_ref));
    const v = enabled && sc.verse_mode !== 'REFLECTION_ONLY' && normalizeVerseRef(sc.surah_ayah_ref || qScene?.surah_ayah_ref || '');
    if (v) {
      verses30d.add(v);
      if (within14d) {
        verses14d.add(v);
        const s = extractSurahNumber(v);
        if (s) surahs14d.add(s);
      }
    }
  }
  return {
    verse_policy: versePolicy(channelId),
    verses: Array.from(verses30d),
    verses_30d: Array.from(verses30d),
    verses_14d: Array.from(verses14d),
    surahs_14d: Array.from(surahs14d),
    topics: Array.from(new Set(topics)).slice(0, 40),
    last_5_published_titles: last5PublishedTitles,
  };
}
