/**
 * P2Media Clean Architecture — Episode Metadata, SEO, Schedule & Modesty Guards (Application)
 * ===========================================================================================
 */

import {
  detectCrossChannelContamination,
  detectReligiousModestyViolation,
} from '../../_creator-core.js';
import { buildScheduledPublishAtIso } from '../../_audience-intelligence.js';
import { filterTasksForSlotTopic } from '../../_domain/media/episode-pure-policies.js';

export const isProduction = env => String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
export const productionChannelPaused = () => ({
  ok: false, skipped: true, status: 'STUDIO_CHANNEL_NOT_ACTIVE', retryable: false, episode: null,
});
export const councilReleaseBlocked = () => ({
  ok: false, status: 'COUNCIL_STUDIO_RELEASE_UNVERIFIED', retryable: false, episode: null,
});


export function resolveLockedEpisodeTitle({ agt08ApprovedTitle = '', agt04GeneratedTitle = '', recentTitles = [], channelId = 'tamanina_space' } = {}) {
  const locked = String(agt08ApprovedTitle || '').trim().slice(0, 72);
  const generated = String(agt04GeneratedTitle || '').trim().slice(0, 72);
  if (!locked) return { title_ar: generated, title_locked_by_agt08: false };
  const norm = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const isDup = (Array.isArray(recentTitles) ? recentTitles : []).some((t) => norm(t) === norm(locked));
  const contam = detectCrossChannelContamination(channelId, locked);
  if (isDup || contam?.contaminated) {
    return { title_ar: generated || locked, title_locked_by_agt08: false };
  }
  return { title_ar: locked, title_locked_by_agt08: true };
}

/**
 * Exact YouTube Data API v3 tag wire-length calculator:
 * YouTube enforces <= 500 total chars including commas between tags AND +2 quote chars
 * around every multi-word tag containing whitespace (matching `studio/shadow_render.py`).
 */
export function computeYouTubeTagsWireChars(tags = []) {
  const list = Array.isArray(tags) ? tags : [];
  let total = 0;
  for (let i = 0; i < list.length; i += 1) {
    const t = String(list[i] || '').trim();
    if (!t) continue;
    total += t.length + (total > 0 ? 1 : 0) + (/\s/.test(t) ? 2 : 0);
  }
  return total;
}

/**
 * Creative & SEO Bridge (AGT-08 آدم):
 * Extracts researched, policy-safe YouTube tags & hashtags from:
 *   1) Explicit structured `pTamSeo` (`youtube_tags`, `youtube_hashtags`, `tiktok_hashtags`),
 *   2) Verbatim `AGT-08` workday deliverables (`تاغز:` / `الوسوم:` / `#hashtags`),
 *   3) Hashtags in `descriptionAr`, plus canonical channel/Quran anchors when applicable.
 * Automatically strips misleading reality tags (e.g. `قصص واقعية`) on fictional/illustrative stories
 * and filters any cross-channel contamination while staying within YouTube's 15-tag / 450-char budget.
 */
export function extractAgt08SeoPackage(completedTasks = [], {
  channelId = 'tamanina_space',
  channelName = 'مساحة طمأنينة',
  titleAr = '',
  topicAr = '',
  descriptionAr = '',
  pTamSeo = null,
  finalAyahRef = null,
  slot = '',
  siblingTopicAr = '',
} = {}) {
  const isFictional = /(?:قصة\s+خيالية|توضيحية|خيالية\s+توضيحية|غير\s+حقيقية|حكاية\s+جار|أبو\s+سيد|النجّار)/i.test(`${descriptionAr} ${titleAr} ${topicAr}`) || (channelId === 'tamanina_space' && !/(?:موثّق[ةه]|سيرة\s+الصحابي|تاريخ\s+موثق)/i.test(`${descriptionAr} ${titleAr}`));
  const misleadingRealityRe = /(?:قصص\s+واقعية|قصة\s+حقيقية|قصص\s+من\s+الواقع|واقعية\s+مؤثرة|حقيقية\s+مؤثرة)/i;
  const cleanTag = (raw) => {
    const normalized = String(raw || '')
      .replace(/^[#•\-–—*0-9.)\s]+/, '')
      .replace(/[*«»"'`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normalized) return '';
    // Skip long descriptive sentences / channel mission bios that would get chopped mid-word on YouTube
    if (normalized.length > 48 && normalized.split(/\s+/).length >= 6) return '';
    if (normalized.length <= 40) return normalized;
    const cut = normalized.slice(0, 40);
    const lastSpace = cut.lastIndexOf(' ');
    return (lastSpace >= 12 ? cut.slice(0, lastSpace) : cut).trim();
  };
  const cleanHashtag = (raw) => {
    const body = String(raw || '')
      .replace(/^#+/, '')
      .replace(/[^\p{L}\p{N}_]/gu, '')
      .trim()
      .slice(0, 38);
    return body.length >= 2 ? `#${body}` : '';
  };

  const scopedTasks = (topicAr && siblingTopicAr)
    ? filterTasksForSlotTopic(completedTasks, { slot, slotTopicAr: topicAr, siblingTopicAr })
    : completedTasks;
  const agt08Tasks = (Array.isArray(scopedTasks) ? scopedTasks : [])
    .filter((t) => (t?.data?.owner_role_id || t?.data?.artifact?.employee_id || t?.owner_role_id || '') === 'AGT-08')
    .sort((a, b) => Number(b?.data?.ordinal || b?.ordinal || 0) - Number(a?.data?.ordinal || a?.ordinal || 0));

  const rawTags = [];
  const rawHashtags = [];

  if (Array.isArray(pTamSeo?.youtube_tags)) rawTags.push(...pTamSeo.youtube_tags);
  if (Array.isArray(pTamSeo?.youtube_hashtags)) rawHashtags.push(...pTamSeo.youtube_hashtags);

  for (const t of agt08Tasks) {
    const structured = t?.data?.artifact?.structured || t?.artifact?.structured || null;
    if (structured && (Array.isArray(structured.youtube_tags) || Array.isArray(structured.youtube_hashtags))) {
      if (Array.isArray(structured.youtube_tags)) rawTags.push(...structured.youtube_tags);
      if (Array.isArray(structured.youtube_hashtags)) rawHashtags.push(...structured.youtube_hashtags);
      continue;
    }
    const txt = String(t?.data?.artifact?.text_ar || t?.artifact?.text_ar || '');
    const tagBlock = txt.match(/\*{0,2}(?:تاغز|التاغز|الوسوم|وسوم|الكلمات المفتاحية|كلمات مفتاحية|Tags)\s*[:：]\*{0,2}\s*([^\n]+(?:\n(?![#*]{1,3}\s|\*{2})[^\n]+){0,2})/i);
    if (tagBlock && tagBlock[1]) {
      for (const piece of tagBlock[1].split(/[,،|•\n]+/)) {
        if (piece.trim()) rawTags.push(piece);
      }
    }
    for (const m of txt.matchAll(/#[\p{L}\p{N}_]{2,36}/gu)) {
      rawHashtags.push(m[0]);
    }
  }
  for (const m of String(descriptionAr || '').matchAll(/#[\p{L}\p{N}_]{2,36}/gu)) {
    rawHashtags.push(m[0]);
  }

  // Always preserve canonical brand anchor + Quran anchor when AYAH_ANCHORED.
  // Discovery-First YouTube Hashtag Order: YouTube displays ONLY the first 3 hashtags above the video title.
  // Put the 2 strongest topic/Quran discovery hashtags + `#shorts` in slots 1–3, and place the channel brand
  // hashtag cleanly in slot 4 so small/growing channels never waste their top discovery slot!
  if (channelName) rawTags.unshift(channelName);
  const brandHash = cleanHashtag(String(channelName || '').replace(/\s+/g, '_'));
  const topicPriorityHashes = [];
  if (finalAyahRef) {
    rawTags.push('القرآن الكريم', 'تلاوة خاشعة');
    topicPriorityHashes.push('#القرآن_الكريم');
  }
  const nonBrandRawHashtags = rawHashtags.filter((r) => {
    const h = cleanHashtag(r);
    return h && h.toLowerCase() !== '#shorts' && (!brandHash || h.toLowerCase() !== brandHash.toLowerCase());
  });
  const orderedDiscoveryHashes = [...topicPriorityHashes, ...nonBrandRawHashtags];

  // If topicAr has clean Arabic words and tags are still sparse, derive 2 concise topic phrases safely
  if (rawTags.length < 4 && topicAr) {
    const topicClean = cleanTag(topicAr.replace(/[…،.:!?]/g, ' '));
    if (topicClean.length >= 4) rawTags.push(topicClean);
  }

  const seenTags = new Set();
  const youtubeTags = [];
  for (const r of rawTags) {
    const tag = cleanTag(r);
    if (!tag || tag.length < 2) continue;
    if (isFictional && misleadingRealityRe.test(tag)) continue;
    if (detectCrossChannelContamination(channelId, tag)?.contaminated) continue;
    const key = tag.toLowerCase();
    if (seenTags.has(key)) continue;
    const nextWireChars = computeYouTubeTagsWireChars([...youtubeTags, tag]);
    if (youtubeTags.length >= 15 || nextWireChars > 460) break;
    seenTags.add(key);
    youtubeTags.push(tag);
  }

  const seenHashes = new Set();
  const discoveryTop = [];
  for (const r of orderedDiscoveryHashes) {
    const h = cleanHashtag(r);
    if (!h) continue;
    if (isFictional && misleadingRealityRe.test(h.replace(/_/g, ' '))) continue;
    if (detectCrossChannelContamination(channelId, h.replace(/_/g, ' '))?.contaminated) continue;
    const key = h.toLowerCase();
    if (seenHashes.has(key)) continue;
    if (discoveryTop.length >= 3) break;
    seenHashes.add(key);
    discoveryTop.push(h);
  }
  const youtubeHashtags = [
    ...discoveryTop.slice(0, 2),
    '#shorts',
    ...(brandHash && !seenHashes.has(brandHash.toLowerCase()) ? [brandHash] : []),
    ...discoveryTop.slice(2, 3),
  ].slice(0, 5);

  const tiktokHashtags = youtubeHashtags.filter((h) => h.toLowerCase() !== '#shorts').slice(0, 5);
  const finalTags = youtubeTags.length ? youtubeTags : [channelName || 'مساحة طمأنينة'];
  return {
    youtube_tags: finalTags,
    youtube_tags_chars: computeYouTubeTagsWireChars(finalTags),
    youtube_hashtags: youtubeHashtags,
    tiktok_hashtags: tiktokHashtags,
    is_fictional_guard: isFictional,
    source: (Array.isArray(pTamSeo?.youtube_tags) && pTamSeo.youtube_tags.length > 0)
      ? 'pod_structured_seo'
      : (agt08Tasks.length > 0 ? 'agt08_workday_bridge' : 'channel_baseline'),
  };
}

/**
 * Strips misleading reality/cross-channel hashtags from `description_ar` and reconciles
 * the trailing hashtag line with the verified, discovery-first `youtube_hashtags` list.
 */
export function sanitizeEpisodeDescriptionWithHashtags(descriptionAr = '', seoPackage = {}) {
  const verifiedHashes = Array.isArray(seoPackage?.youtube_hashtags) ? seoPackage.youtube_hashtags.filter(Boolean) : [];
  const rawDesc = String(descriptionAr || '').trim();
  const bodyWithoutHashes = rawDesc
    .replace(/#[\p{L}\p{N}_]{2,40}/gu, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!verifiedHashes.length) return bodyWithoutHashes || rawDesc;
  return bodyWithoutHashes ? `${bodyWithoutHashes}\n${verifiedHashes.join(' ')}` : verifiedHashes.join(' ');
}

/**
 * Creative Art-Direction Bridge (AGT-05 يارا + AGT-15 مالك):
 * Extracts explicit hex palette (`bg`, `accent`, `text`) and layout/typography directives
 * (`text_position`, `text_align`, `show_ornament`) authored by AGT-05 / AGT-15 during the workday
 * so Studio rendering actually executes their visual direction instead of copying a fixed template.
 */

export function resolveCollisionFreePublishSchedule({
  preferredHhmm = '',
  baseDateCairo = '',
  occupiedUtcSlots = [],
  slot = 'primary',
  maxHorizonHours = 48,
  notBeforeMs = 0, // nothing may open to viewers before this moment
} = {}) {
  const earliestMs = Math.max(Date.now(), notBeforeMs);
  const earliestDate = notBeforeMs ? new Date(earliestMs + 2 * 60 * 60 * 1000).toISOString().slice(0, 10) : '';
  const occupied = new Set(
    (Array.isArray(occupiedUtcSlots) ? occupiedUtcSlots : [])
      .map((iso) => String(iso || '').trim().slice(0, 16))
      .filter((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))
  );
  const cleanHm = (raw) => {
    const m = String(raw || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  };
  const primaryChoice = cleanHm(preferredHhmm) || (slot === 'secondary' ? '21:30' : '18:30');
  const [baseH, baseM] = primaryChoice.split(':').map(Number);
  const shiftMinutes = [0, 180, 120, -120, 240, 360, -180];
  let fallbackSched = null;
  for (const delta of shiftMinutes) {
    const totalMin = ((baseH * 60 + baseM + delta) % 1440 + 1440) % 1440;
    const candHhmm = `${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
    const sched = buildScheduledPublishAtIso(candHhmm, {
      baseDateCairo: earliestDate > baseDateCairo ? earliestDate : baseDateCairo,
      nowMs: earliestMs,
      rollToNextDay: true,
      maxHorizonHours,
    });
    if (!fallbackSched) fallbackSched = { ...sched, chosen_hhmm_cairo: candHhmm, collision_shifted: false };
    const key = String(sched.scheduled_publish_at_utc || '').slice(0, 16);
    if (key && !occupied.has(key)) {
      return { ...sched, chosen_hhmm_cairo: candHhmm, collision_shifted: delta !== 0 };
    }
  }
  return fallbackSched;
}


export function enforceTamaninaReligiousModestyGate(episodePayload = {}, channelId = 'tamanina_space') {
  const check = detectReligiousModestyViolation(episodePayload, { channelId });
  if (check.blocked) {
    return {
      ok: false,
      status: 'BLOCKED',
      code: 'POLICY_RELIGIOUS_MODESTY_GUARD',
      matched_terms: check.matched_terms,
      reason_ar: check.reason_ar,
    };
  }
  return { ok: true, status: 'ALLOWED', code: null, matched_terms: [] };
}

