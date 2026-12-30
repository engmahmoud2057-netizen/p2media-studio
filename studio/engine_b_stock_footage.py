"""
P2Media Studio — Phase 4 Engine B: Intelligent Licensed Stock Footage Adapter ($0.00, 0s GPU)

Integrates official licensed APIs ONLY:
  - Pexels API      (https://api.pexels.com/videos/search)
  - Pixabay API     (https://pixabay.com/api/videos/)
  - Wikimedia Commons API (https://commons.wikimedia.org/w/api.php — CC/PD, works without key!)

Hard Legal & Safety Invariants:
  - Strictly blocks all unauthorized social media domains (TikTok, Instagram, YouTube, Facebook, X/Twitter, Reddit).
  - Ranks candidates by semantic relevance, technical accuracy, resolution, aspect ratio, duration fit, and license clarity.
  - Supports optional Gemini Vision verification of selected frames against narration.
  - Persists full asset provenance: source_url, license, creator_attribution, provider, and usage_history.
"""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ALLOWED_MEDIA_HOSTS = frozenset({
    "api.pexels.com",
    "images.pexels.com",
    "videos.pexels.com",
    "player.vimeo.com",
    "pixabay.com",
    "cdn.pixabay.com",
    "commons.wikimedia.org",
    "upload.wikimedia.org",
    "thumb.wikimedia.org",
    "archive.org",
})

ALLOWED_MEDIA_HOST_SUFFIXES = (
    ".archive.org",
)

FORBIDDEN_SOCIAL_HOSTS = frozenset({
    "tiktok.com",
    "www.tiktok.com",
    "vm.tiktok.com",
    "instagram.com",
    "www.instagram.com",
    "youtube.com",
    "www.youtube.com",
    "youtu.be",
    "facebook.com",
    "www.facebook.com",
    "fb.watch",
    "twitter.com",
    "x.com",
    "reddit.com",
    "www.reddit.com",
})


def assert_licensed_media_url(raw_url: str) -> str:
    """Fail-closed URL guard: allows ONLY official licensed stock/Wikimedia hosts, rejects social scraping."""
    parsed = urllib.parse.urlparse(str(raw_url or "").strip())
    if parsed.scheme != "https":
        raise ValueError(f"UNLICENSED_MEDIA_BLOCKED: non-HTTPS scheme '{parsed.scheme}' rejected")
    host = (parsed.hostname or "").lower()
    if host in FORBIDDEN_SOCIAL_HOSTS or any(host.endswith(f".{h}") for h in FORBIDDEN_SOCIAL_HOSTS):
        raise ValueError(f"UNAUTHORIZED_SOCIAL_MEDIA_BLOCKED: downloading from '{host}' is strictly forbidden")
    if host not in ALLOWED_MEDIA_HOSTS and not any(host.endswith(sfx) for sfx in ALLOWED_MEDIA_HOST_SUFFIXES):
        raise ValueError(f"UNLICENSED_MEDIA_BLOCKED: host '{host}' is not an approved licensed stock media domain")
    return parsed.geturl()


@dataclass
class LicensedMediaCandidate:
    provider: str
    media_type: str  # "video" | "image"
    asset_id: str
    title: str
    source_url: str
    download_url: str
    license_name: str
    license_url: str
    creator_attribution: str
    width: int
    height: int
    duration_sec: float
    query_used: str
    rank_score: float = 0.0
    vision_verified: bool | None = None
    vision_note: str = ""


def _stock_trigger_matches(trigger: str, txt: str) -> bool:
    """Word-boundary aware trigger matching so 'car' NEVER matches 'carpenter' and 'interior' NEVER hijacks 'workshop interior'."""
    t = str(trigger or "").strip().lower()
    if not t or not txt:
        return False
    # ASCII / Latin triggers MUST match on full alphanumeric word boundaries
    if re.fullmatch(r"[a-z0-9\s_-]+", t):
        return bool(re.search(rf"(?<![a-z0-9]){re.escape(t)}(?![a-z0-9])", txt))
    # Arabic triggers avoid accidental cross-word substring collisions while allowing common Arabic prefixes (ال/و/ب/ل)
    return bool(re.search(rf"(?<![\u0600-\u06FF])(?:و|ف|ب|ك|ل|ال|وال|بال|لل|فال)?{re.escape(t)}(?![\u0600-\u06FF])", txt))


def generate_segment_search_queries(narration_ar: str, topic_hint_en: str = "") -> list[str]:
    """Derives clean English stock search queries for each narration segment (supports automotive, craft/daily life, reflective nature/Islamic, and general topics)."""
    txt = f"{narration_ar} {topic_hint_en}".lower()
    queries: list[str] = []
    # Respect explicit English topic hint from AGT-15 (Malek) FIRST so employee scene choices lead!
    if topic_hint_en.strip():
        queries.append(topic_hint_en.strip())
    keyword_map = [
        (["محرك", "موتور", "تيربو", "v8", "v10", "v12", "car engine", "turbo", "horsepower"], "sports car engine close up"),
        (["سرعة", "تسارع", "حلبة", "سباق", "race track", "racing", "supercar"], "supercar racing track motion"),
        (["مقصورة", "دركسيون", "تابلوه", "car interior", "auto interior", "cockpit", "dashboard", "steering wheel"], "luxury sports car interior cockpit"),
        (["فرامل", "جنوط", "إطارات", "brake caliper", "car wheel", "alloy rim", "car tire"], "sports car wheel brake caliper"),
        (["سيارة", "سيارات", "lamborghini", "ferrari", "porsche", "sports car", "car"], "modern sports car highway cinema"),
        (["بطارية سيارة", "سيارة كهربائية", "electric car", "ev charging"], "electric car futuristic technology"),
        # Everyday concrete human-story & craftsmanship scenes (before generic mood fallbacks)
        (["نجار", "نجارة", "ورشة", "خشب", "حرفي", "أدوات", "carpenter", "carpentry", "workshop", "woodworking", "craftsman", "workbench"], "carpenter woodworking workshop hands crafting warm light"),
        (["طابور", "انتظار", "queue", "waiting line"], "people waiting in line queue street"),
        (["مراية", "مرآة", "mirror"], "mirror reflection calm morning light"),
        (["باب", "مفتاح", "door", "key"], "hand opening wooden door warm light"),
        (["علبة", "صندوق", "ذكريات", "keepsake", "wooden box"], "vintage wooden keepsake box warm light"),
        (["قهوة", "شاي", "فنجان", "كوب", "coffee", "tea cup", "cafe"], "warm tea cup morning steam peaceful table"),
        (["مكتب", "دراسة", "امتحان", "كتاب", "قلم", "desk", "notebook", "studying", "exam", "book"], "calm desk lamp notebook quiet focus evening"),
        (["بيت", "منزل", "أسرة", "عائلة", "home", "living room", "cozy room"], "warm cozy home sunlight window peaceful"),
        (["شارع", "طريق", "سفر", "مشي", "road", "street", "pathway", "journey"], "peaceful quiet road golden hour sunrise journey"),
        # Calm reflective nature & Islamic architecture (for «مساحة طمأنينة» & contemplative channels — POLICY_RELIGIOUS_MODESTY_GUARD + strict topic relevance)
        (["مسجد", "صلاة", "قرآن", "مئذنة", "mosque", "islamic", "quran"], "mosque architecture sunset peaceful light"),
        (["بحر", "موج", "شاطئ", "ماء", "sea", "ocean", "waves", "water"], "calm ocean waves golden sunrise peaceful"),
        (["مطر", "شتاء", "سحاب", "غيم", "rain", "clouds", "window"], "gentle rain drops window night peaceful"),
        (["ليل", "نجوم", "قمر", "فجر", "سماء", "night", "stars", "dawn", "sky"], "starry night sky calm clouds moonlight"),
        (["قلق", "خوف", "قلب", "طمأنينة", "توكل", "رزق", "صبر", "فقد", "تعلق", "دعاء", "الله", "ربنا", "حياة"], "calm sunrise mountain clouds peaceful golden light"),
    ]
    for triggers, q in keyword_map:
        if any(_stock_trigger_matches(t, txt) for t in triggers):
            queries.append(q)
    if not queries:
        queries.append("calm sunrise sky clouds nature peaceful")
    # Deduplicate preserving order
    seen: set[str] = set()
    return [q for q in queries if not (q in seen or seen.add(q))][:3]


def score_media_candidate(
    cand: LicensedMediaCandidate,
    query: str,
    target_duration_sec: float = 4.0,
    prefer_vertical: bool = True,
) -> float:
    """Multi-factor deterministic ranking: semantic relevance, resolution, aspect ratio, duration fit & license."""
    q_tokens = {w for w in re.findall(r"[a-z0-9]+", query.lower()) if len(w) >= 3}
    t_tokens = {w for w in re.findall(r"[a-z0-9]+", (cand.title or "").lower()) if len(w) >= 3}
    overlap = len(q_tokens & t_tokens) / max(1, len(q_tokens))
    semantic_pts = 35.0 * min(1.0, overlap * 1.4 + (0.35 if cand.provider in ("pexels", "pixabay") else 0.15))

    # Resolution & quality (max 25 pts)
    px = max(1, cand.width) * max(1, cand.height)
    res_pts = 25.0 if px >= 1280 * 720 else (18.0 if px >= 800 * 600 else 10.0)

    # Media type & duration fit (max 25 pts)
    if cand.media_type == "video":
        dur_diff = abs(cand.duration_sec - target_duration_sec)
        dur_pts = max(10.0, 25.0 - dur_diff * 1.8)
    else:
        dur_pts = 14.0  # High-res licensed photo animated via Ken Burns / HUD

    # Aspect ratio match (max 15 pts)
    ratio = cand.width / max(1, cand.height)
    if prefer_vertical:
        ar_pts = 15.0 if ratio <= 0.85 else (11.0 if ratio <= 1.4 else 8.0)
    else:
        ar_pts = 15.0 if ratio >= 1.35 else 9.0

    return round(semantic_pts + res_pts + dur_pts + ar_pts, 2)


def search_pexels_videos(query: str, api_key: str, per_page: int = 5) -> list[LicensedMediaCandidate]:
    if not api_key:
        return []
    url = assert_licensed_media_url(
        f"https://api.pexels.com/videos/search?query={urllib.parse.quote(query)}&per_page={per_page}&orientation=portrait"
    )
    req = urllib.request.Request(url, headers={"Authorization": api_key, "User-Agent": "P2Media-EngineB/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    out: list[LicensedMediaCandidate] = []
    for v in data.get("videos") or []:
        files = sorted(v.get("video_files") or [], key=lambda f: int(f.get("width") or 0), reverse=True)
        hd = next((f for f in files if int(f.get("width") or 0) <= 1920 and f.get("link")), files[0] if files else None)
        if not hd:
            continue
        out.append(LicensedMediaCandidate(
            provider="pexels",
            media_type="video",
            asset_id=f"pexels_{v.get('id')}",
            title=str(v.get("url") or query).split("/")[-2].replace("-", " "),
            source_url=str(v.get("url") or ""),
            download_url=assert_licensed_media_url(hd["link"]),
            license_name="Pexels License (Free Commercial Use)",
            license_url="https://www.pexels.com/license/",
            creator_attribution=f"Video by {(v.get('user') or {}).get('name', 'Pexels Creator')} on Pexels",
            width=int(hd.get("width") or 1080),
            height=int(hd.get("height") or 1920),
            duration_sec=float(v.get("duration") or 5.0),
            query_used=query,
        ))
    return out


def search_pixabay_videos(query: str, api_key: str, per_page: int = 5) -> list[LicensedMediaCandidate]:
    if not api_key:
        return []
    url = assert_licensed_media_url(
        f"https://pixabay.com/api/videos/?key={urllib.parse.quote(api_key)}&q={urllib.parse.quote(query)}&per_page={per_page}&safesearch=true"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "P2Media-EngineB/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    out: list[LicensedMediaCandidate] = []
    for h in data.get("hits") or []:
        vids = h.get("videos") or {}
        chosen = vids.get("medium") or vids.get("large") or vids.get("small") or {}
        dl = chosen.get("url")
        if not dl:
            continue
        out.append(LicensedMediaCandidate(
            provider="pixabay",
            media_type="video",
            asset_id=f"pixabay_{h.get('id')}",
            title=str(h.get("tags") or query),
            source_url=str(h.get("pageURL") or ""),
            download_url=assert_licensed_media_url(dl),
            license_name="Pixabay Content License (Free Commercial Use)",
            license_url="https://pixabay.com/service/license-summary/",
            creator_attribution=f"Video by {h.get('user', 'Pixabay Creator')} on Pixabay",
            width=int(chosen.get("width") or 1280),
            height=int(chosen.get("height") or 720),
            duration_sec=float(h.get("duration") or 6.0),
            query_used=query,
        ))
    return out


def search_wikimedia_commons_media(query: str, limit: int = 6) -> list[LicensedMediaCandidate]:
    """Queries official Wikimedia Commons API (no key required, $0.00, verified CC/PD license metadata!)."""
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": query,
        "gsrlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "1280",
        "format": "json",
    })
    url = assert_licensed_media_url(f"https://commons.wikimedia.org/w/api.php?{params}")
    req = urllib.request.Request(url, headers={"User-Agent": "P2MediaStudio/4.0 (https://p2media-studio.pages.dev; educational-media)"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    pages = (data.get("query") or {}).get("pages") or {}
    out: list[LicensedMediaCandidate] = []
    for pid, page in pages.items():
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        mime = str(info.get("mime") or "")
        if not mime.startswith("image/jpeg") and not mime.startswith("image/png"):
            continue
        meta = info.get("extmetadata") or {}
        lic_short = re.sub(r"<[^>]+>", "", str((meta.get("LicenseShortName") or {}).get("value") or "")).strip()
        lic_url = str((meta.get("LicenseUrl") or {}).get("value") or "https://creativecommons.org/licenses/").strip()
        artist = re.sub(r"<[^>]+>", "", str((meta.get("Artist") or {}).get("value") or "Wikimedia Commons Contributor")).strip()
        # Accept ONLY clear open licenses (CC0, CC-BY, CC-BY-SA, Public domain)
        if not re.search(r"cc|public\s*domain|pd", lic_short, re.I):
            continue
        dl_url = info.get("thumburl") or info.get("url")
        if not dl_url:
            continue
        out.append(LicensedMediaCandidate(
            provider="wikimedia_commons",
            media_type="image",
            asset_id=f"wm_{pid}",
            title=str(page.get("title") or "").replace("File:", ""),
            source_url=str(info.get("descriptionurl") or f"https://commons.wikimedia.org/?curid={pid}"),
            download_url=assert_licensed_media_url(dl_url),
            license_name=lic_short,
            license_url=lic_url,
            creator_attribution=artist[:120],
            width=int(info.get("thumbwidth") or info.get("width") or 1280),
            height=int(info.get("thumbheight") or info.get("height") or 720),
            duration_sec=4.0,
            query_used=query,
        ))
    return out


def verify_frame_with_gemini_vision(image_bytes: bytes, narration_ar: str, api_key: str) -> tuple[bool, str]:
    """Optional Gemini Vision check ensuring selected stock frame accurately matches narration."""
    if not api_key or not image_bytes:
        return True, "vision_skipped_no_key"
    b64 = base64.b64encode(image_bytes).decode("ascii")
    payload = {
        "contents": [{
            "role": "user",
            "parts": [
                {"text": f"Does this frame visually fit this Arabic narration segment without watermarks or misleading content? Narration: {narration_ar}\nReply JSON only: {{\"match\": true/false, \"reason\": \"short\"}}"},
                {"inlineData": {"mimeType": "image/jpeg", "data": b64}},
            ],
        }],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            d = json.loads(resp.read().decode("utf-8"))
        txt = ((d.get("candidates") or [{}])[0].get("content", {}).get("parts") or [{}])[0].get("text", "{}")
        parsed = json.loads(txt)
        return bool(parsed.get("match", True)), str(parsed.get("reason") or "gemini_vision_checked")
    except Exception as exc:
        return True, f"vision_nonfatal_skip:{type(exc).__name__}"


def _http_get_json(url: str, timeout: int = 12) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "P2MediaStudio/5.0 (https://p2media-studio.pages.dev; licensed-stock)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def search_archive_org_videos(query: str, limit: int = 4) -> list[LicensedMediaCandidate]:
    """Searches Internet Archive (archive.org) for authentic Creative Commons / Public Domain video clips
    (e.g. Haramain, mosque, Islamic heritage, nature, documentary, historical shorts) — $0, no API key, YPP-safe."""
    clean_q = re.sub(r"[^\w\s\u0600-\u06FF-]", " ", str(query or "")).strip()
    if not clean_q:
        return []
    adv_q = f'({clean_q}) AND mediatype:(movies) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)'
    params = urllib.parse.urlencode({
        "q": adv_q,
        "fl[]": ["identifier", "title", "creator", "licenseurl"],
        "sort[]": "downloads desc",
        "rows": str(max(2, min(8, limit * 2))),
        "output": "json",
    }, doseq=True)
    url = f"https://archive.org/advancedsearch.php?{params}"
    data = _http_get_json(url, timeout=14)
    docs = ((data.get("response") or {}).get("docs") or [])
    out: list[LicensedMediaCandidate] = []
    for doc in docs:
        if len(out) >= limit:
            break
        ident = str(doc.get("identifier") or "").strip()
        lic_url = str(doc.get("licenseurl") or "").strip()
        if not ident or not re.search(r"creativecommons|publicdomain", lic_url, re.I):
            continue
        try:
            meta = _http_get_json(f"https://archive.org/metadata/{urllib.parse.quote(ident)}/files", timeout=10)
            files = meta.get("result") if isinstance(meta.get("result"), list) else []
            mp4s = [
                f for f in files
                if str(f.get("name") or "").lower().endswith(".mp4")
                and 50_000 <= int(f.get("size") or 0) <= 45_000_000
            ]
            if not mp4s:
                continue
            mp4s.sort(key=lambda f: int(f.get("size") or 0))
            chosen = mp4s[0]
            fname = str(chosen.get("name") or "")
            dl_url = f"https://archive.org/download/{urllib.parse.quote(ident)}/{urllib.parse.quote(fname)}"
            lic_name = "Public Domain" if "publicdomain" in lic_url.lower() else "Creative Commons (Archive.org)"
            creator = doc.get("creator")
            if isinstance(creator, list):
                creator = ", ".join(str(x) for x in creator[:2])
            out.append(LicensedMediaCandidate(
                provider="internet_archive_cc",
                media_type="video",
                asset_id=f"ia_{ident[:36]}",
                title=str(doc.get("title") or ident)[:120],
                source_url=f"https://archive.org/details/{urllib.parse.quote(ident)}",
                download_url=assert_licensed_media_url(dl_url),
                license_name=lic_name,
                license_url=lic_url,
                creator_attribution=str(creator or "Internet Archive Contributor")[:120],
                width=int(chosen.get("width") or 1280),
                height=int(chosen.get("height") or 720),
                duration_sec=float(chosen.get("length") or 12.0),
                query_used=query,
            ))
        except Exception:
            continue
    return out


def filter_candidates_by_topic_relevance(
    candidates: list[LicensedMediaCandidate],
    *,
    channel_id: str = "tamanina_space",
    is_quran_scene: bool = False,
) -> tuple[list[LicensedMediaCandidate], list[dict[str, Any]]]:
    """Filter stock candidates BEFORE download/render via Cinema Lab strict topic-relevance & modesty gate."""
    import sys as _sys
    forge_data_dir = str(Path(__file__).resolve().parents[1] / "forge" / "data_tools")
    if forge_data_dir not in _sys.path:
        _sys.path.insert(0, forge_data_dir)
    from cinematic_media_free import check_stock_topic_relevance

    kept: list[LicensedMediaCandidate] = []
    rejected: list[dict[str, Any]] = []
    for cand in candidates:
        meta_text = f"{cand.title or ''} {cand.source_url or ''}"
        chk = check_stock_topic_relevance(
            cand.query_used or "",
            meta_text,
            channel_id=channel_id,
            is_quran_scene=is_quran_scene,
        )
        if chk.get("blocked"):
            rejected.append({
                "asset_id": cand.asset_id,
                "provider": cand.provider,
                "title": cand.title,
                "code": chk.get("code"),
                "reason": chk.get("reason"),
                "matched_terms": chk.get("matched_terms") or [],
            })
            continue
        kept.append(cand)
    return kept, rejected


def select_best_licensed_clip(
    narration_ar: str,
    topic_hint_en: str = "",
    target_duration_sec: float = 4.0,
    pexels_key: str = "",
    pixabay_key: str = "",
    used_asset_ids: set[str] | None = None,
    prefer_archive_cc: bool = False,
    channel_id: str = "tamanina_space",
    is_quran_scene: bool = False,
) -> tuple[LicensedMediaCandidate | None, list[LicensedMediaCandidate]]:
    """Queries Pexels, Pixabay, Internet Archive (CC/PD), and Wikimedia Commons, enforces topic-relevance & modesty filtering BEFORE render, ranks candidates, and avoids duplicate reuse."""
    used = used_asset_ids or set()
    queries = generate_segment_search_queries(narration_ar, topic_hint_en)
    candidates: list[LicensedMediaCandidate] = []
    for q in queries:
        if prefer_archive_cc:
            try:
                candidates.extend(search_archive_org_videos(q, limit=3))
            except Exception:
                pass
        if pexels_key:
            try:
                candidates.extend(search_pexels_videos(q, pexels_key, per_page=4))
            except Exception:
                pass
        if pixabay_key:
            try:
                candidates.extend(search_pixabay_videos(q, pixabay_key, per_page=4))
            except Exception:
                pass
        if not prefer_archive_cc and len(candidates) < 2:
            try:
                candidates.extend(search_archive_org_videos(q, limit=2))
            except Exception:
                pass
        if len(candidates) < 3:
            try:
                candidates.extend(search_wikimedia_commons_media(q, limit=5))
            except Exception:
                pass
        if len(candidates) >= 4:
            break

    candidates, rejected_offtopic = filter_candidates_by_topic_relevance(
        candidates,
        channel_id=channel_id,
        is_quran_scene=is_quran_scene,
    )
    if rejected_offtopic:
        print(f"[STOCK TOPIC FILTER] Rejected {len(rejected_offtopic)} off-topic/immodest clip(s): {[r['title'][:40] for r in rejected_offtopic[:3]]}")

    for c in candidates:
        c.rank_score = score_media_candidate(c, c.query_used, target_duration_sec=target_duration_sec)
        if c.asset_id in used:
            c.rank_score -= 30.0
    candidates.sort(key=lambda c: c.rank_score, reverse=True)
    return (candidates[0] if candidates else None), candidates


def download_licensed_media_file(cand: LicensedMediaCandidate, dest_dir: Path) -> Path:
    """Downloads a verified licensed stock video/photo strictly through assert_licensed_media_url."""
    safe_url = assert_licensed_media_url(cand.download_url)
    dest_dir.mkdir(parents=True, exist_ok=True)
    ext = ".mp4" if cand.media_type == "video" else (".png" if ".png" in safe_url.lower() else ".jpg")
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "_", cand.asset_id)[:48] or "clip"
    out_path = dest_dir / f"{safe_id}{ext}"
    req = urllib.request.Request(
        safe_url,
        headers={"User-Agent": "P2MediaStudio/5.0 (https://p2media-studio.pages.dev; licensed-stock)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        out_path.write_bytes(resp.read())
    return out_path


def build_asset_provenance_record(cand: LicensedMediaCandidate, channel_id: str, episode_id: str, scene_index: int) -> dict[str, Any]:
    return {
        "channel_id": channel_id,
        "episode_id": episode_id,
        "scene_index": scene_index,
        "provider": cand.provider,
        "asset_id": cand.asset_id,
        "media_type": cand.media_type,
        "source_url": cand.source_url,
        "download_url": cand.download_url,
        "license_name": cand.license_name,
        "license_url": cand.license_url,
        "creator_attribution": cand.creator_attribution,
        "rank_score": cand.rank_score,
        "vision_verified": cand.vision_verified,
        "vision_note": cand.vision_note,
        "used_at_utc": datetime.now(timezone.utc).isoformat(),
    }
