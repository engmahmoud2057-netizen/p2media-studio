#!/usr/bin/env python3
"""
OMEGA 12 Cinema Lab v3 — Multi-Source Free Visual Toolbox ($0.00 Spend)
=======================================================================
Unlocks open, multi-modal cinematic direction across ANY channel without fixed-template lock-in:
  - Mode A (Real 4K Stock & Space Footage):
      * NASA Image & Video Library API (keyless, public-domain 4K Earth/nebula/aurora/sky clips)
      * Pexels Video API & Pixabay Video API (auto-enabled whenever PEXELS_API_KEY / PIXABAY_API_KEY exist)
      * Wikimedia Commons public-domain media API (keyless fallback)
  - Mode B (AI Cinematic Still + Camera Motion):
      * Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` (9,000 free neurons/day)
        + FFmpeg Ken Burns smooth zoompan, vignette, and cinematic color grading
  - Mode C (Generative Motion Graphics & Kinetic Typography):
      * Agent-authored HTML5/CSS/SVG/Canvas rendered via Headless Chromium
  - Mode D (Hybrid Multi-Scene Director Cut):
      * Mixes Modes A + B + C across scenes in ONE video with smooth FFmpeg `xfade` transitions

Channel-Aware Policy Engine:
  - `tamanina_space`: enforces POLICY_QURAN_TTS_FORBIDDEN, NO_MUSIC (mandatory `-an` audio strip
    on all stock clips + approved human reciter only), and POLICY_RELIGIOUS_MODESTY_GUARD
    (allows normal cinematic scenes including men/people/silhouettes/birds/animals/nature;
    blocks ONLY immodest imagery or uncovered women/girls showing hair).
  - Other channels (`zozo_crew`, `p2tech_yt`, future): open styles without `tamanina_space` lock-in.
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "P2Media-OMEGA12-CinemaV3/3.0"

MODESTY_NEGATION_RE = re.compile(
    r"(?:no|zero|without|never|avoid|forbid(?:den)?|exclude|free\s+of)\s+(?:any\s+)?(?:uncovered\s+(?:women|woman|girls|girl|female|hair)|unveiled\s+(?:women|woman|girls|girl)|immodest\s+(?:imagery|attire|clothing|outfit|dress|women|woman)|revealing\s+(?:attire|clothing|outfit|dress)|nudity|bikini|swimwear|lingerie|nsfw)"
    r"|(?:بدون|بلا|دون|صفر|لا\s*يوجد|عدم\s*وجود|ممنوع|تجنب|خال(?:ٍ|ي|ياً|يا)?\s*من)\s+(?:أي\s+)?(?:نساء\s+غير\s+محجبات|امرأة\s+غير\s+محجبة|تبرج|متبرجة|متبرجات|سافرة|صور\s+غير\s+محتشمة|ملابس\s+كاشفة|شعر\s+مكشوف)",
    re.IGNORECASE,
)

IMMODEST_ALWAYS_BLOCKED_RE = re.compile(
    r"\b(?:bikini|swimsuit|swimwear|lingerie|underwear|bra|panties|nude|naked|topless|nsfw|sexy|sensual|seductive|provocative|scantily\s+clad|revealing\s+(?:dress|outfit|clothes|attire|clothing)|cleavage|miniskirt|mini\s+skirt|crop\s+top|tank\s+top|backless|strapless|tight\s+dress|immodest|boudoir|pin[- ]?up|erotic|glamour\s+model)\b"
    r"|\b(?:without\s+(?:a\s+)?hijab|no\s+hijab|uncovered\s+(?:woman|women|girl|girls|female|hair)|unveiled(?:\s+(?:woman|women|girl|girls|female))?|showing\s+hair|bare\s+hair|(?:woman|women|girl|girls|female|lady|bride|model)\s+(?:with\s+)?(?:flowing|long|loose|wavy|curly|blonde|brunette|uncovered|bare)\s+hair|(?:blonde|brunette|long|flowing|wavy|curly|loose)\s+hair\s+(?:woman|women|girl|girls|female|lady|model))\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:تبرج|متبرجة|متبرجات|سافرة|سافرات|غير\s+محتشمة|ملابس\s+كاشفة|ملابس\s+عارية|عارية|عري|بيكيني|مايوه|ملابس\s+داخلية|مكشوفة\s+الشعر|كاشفة\s+الشعر|شعرها\s+مكشوف|بدون\s+حجاب|بلا\s+حجاب|غير\s+محجبة|غير\s+محجبات|إغراء|مفاتن)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)

FEMALE_SUBJECT_RE = re.compile(
    r"\b(?:woman|women|girl|girls|female|lady|ladies|actress|bride|fashion\s+model)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:امرأة|امراة|نساء|فتاة|فتيات|بنت|بنات|سيدة|سيدات|عارضة\s+أزياء)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)
MODEST_HIJAB_QUALIFIER_RE = re.compile(
    r"\b(?:hijab|hijabi|niqab|abaya|headscarf|veiled|modestly\s+covered|fully\s+covered)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:محجبة|محجبات|منتقبة|حجاب|عباءة\s+محتشمة|محتشمة)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)


def get_channel_cinema_policy(channel_id: str = "tamanina_space") -> dict[str, Any]:
    """Channel-aware policy engine — works across any channel without hardcoding tamanina_space globally."""
    cid = str(channel_id or "tamanina_space").strip().lower()
    if cid == "tamanina_space":
        return {
            "channel_id": cid,
            "strip_stock_audio": True,
            "ffmpeg_audio_strip_flag": "-an",
            "no_music": True,
            "quran_tts_forbidden": True,
            "religious_modesty_guard": True,
            "allowed_reciters": ["ar.alafasy", "ar.husary", "ar.minshawi"],
            "dramatic_silence_sec": 0.45,
        }
    return {
        "channel_id": cid,
        "strip_stock_audio": False,
        "ffmpeg_audio_strip_flag": None,
        "no_music": False,
        "quran_tts_forbidden": False,
        "religious_modesty_guard": False,
        "allowed_reciters": [],
        "dramatic_silence_sec": 0.0,
    }


def check_media_policy(text: str, channel_id: str = "tamanina_space") -> dict[str, Any]:
    """Enforce POLICY_RELIGIOUS_MODESTY_GUARD on tamanina_space ONLY (allows men/people/silhouettes/birds/animals/nature; blocks ONLY immodest imagery or uncovered women)."""
    policy = get_channel_cinema_policy(channel_id)
    if not policy["religious_modesty_guard"]:
        return {"blocked": False, "code": None, "matched_terms": []}
    cleaned = MODESTY_NEGATION_RE.sub(" ", str(text or ""))
    matches = [m.group(0).strip() for m in IMMODEST_ALWAYS_BLOCKED_RE.finditer(cleaned) if m.group(0).strip()]
    if not matches:
        fem = FEMALE_SUBJECT_RE.search(cleaned)
        if fem and not MODEST_HIJAB_QUALIFIER_RE.search(cleaned):
            matches.append(f"{fem.group(0).strip()} (uncovered/unqualified)")
    if matches:
        return {
            "blocked": True,
            "code": "POLICY_RELIGIOUS_MODESTY_GUARD",
            "matched_terms": sorted(set(matches)),
        }
    return {"blocked": False, "code": None, "matched_terms": []}


OFF_TOPIC_CONTEMPLATIVE_JARRING_RE = re.compile(
    r"\b(?:cat|cats|kitten|kittens|kitty|feline|tabby|persian\s+cat|dog|dogs|puppy|puppies|pet|pets|hamster|guinea\s+pig|"
    r"sofa|couch|living\s+room|bedroom|kitchen|burger|pizza|fast\s+food|cocktail|beer|wine|alcohol|vodka|whiskey|"
    r"nightclub|clubbing|party|rave|disco|casino|poker|gambling|slot\s+machine|"
    r"sports\s+car|supercar|drift|racing\s+car|boxing|treadmill|gym\s+workout|bodybuilder|"
    r"meme|prank|comedy|funny\s+fail|tiktok\s+dance|makeup\s+tutorial|cosmetics|lipstick|wedding\s+dance|"
    r"office\s+meeting|laptop\s+typing|cryptocurrency|bitcoin|memecoin|stock\s+market\s+chart)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:قط|قطة|قطط|كلب|كلاب|مطبخ|ملهى|حفلة|مكياج|خمور|كازينو|ميمز)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)

UNREQUESTED_CHILD_CLIP_RE = re.compile(
    r"\b(?:baby|babies|toddler|toddlers|infant|infants|preschool|kindergarten|little\s+boy|little\s+girl|child|children|kid|kids)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:طفل|طفلة|أطفال|رضيع|صغير)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)

CHILD_QUERY_INTENT_RE = re.compile(
    r"\b(?:baby|babies|toddler|infant|child|children|kid|kids|family|parent|parents|mother|father|son|daughter|school|boy|girl)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:طفل|طفلة|أطفال|عائلة|أسرة|أب|أم|ابن|ابنة|أبناء|تربية)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)

CONTEMPLATIVE_VISUAL_DOMAIN_RE = re.compile(
    r"\b(?:sky|star|stars|starry|moon|moonlight|sun|sunrise|sunset|dawn|dusk|twilight|cloud|clouds|rain|raindrop|raindrops|"
    r"water|ocean|sea|wave|waves|river|lake|waterfall|stream|mountain|mountains|valley|forest|tree|trees|leaf|leaves|flower|garden|"
    r"desert|dune|dunes|sand|mosque|masjid|minaret|arch|courtyard|islamic|lantern|candle|light|sunlight|golden|amber|glow|"
    r"aurora|nebula|cosmos|galaxy|earth|space|planet|nature|landscape|horizon|mist|fog|wind|breeze|bird|birds|dove|eagle|deer|horse|"
    r"man|men|pray|prayer|praying|worship|quran|book|pages|calligraphy|geometry|geometric|silhouette|night|calm|peace|peaceful|"
    r"serene|serenity|tranquil|quiet|reflection|shadow|window|glass|haram|kaaba|makkah|mecca|madinah|medina|crescent|dome)\b"
    r"|(?<![\u0600-\u06FF])(?:سماء|نجوم|قمر|شمس|فجر|غروب|سحاب|مطر|بحر|موج|ماء|نهر|جبل|غابة|صحراء|مسجد|مئذنة|قرآن|ضوء|نور|طبيعة|طمأنينة|سكينة|طير|طيور)(?![\u0600-\u06FF])",
    re.IGNORECASE,
)


def check_stock_topic_relevance(
    query: str,
    clip_text: str,
    *,
    channel_id: str = "tamanina_space",
    is_quran_scene: bool = False,
) -> dict[str, Any]:
    """Strict pre-render topic-relevance & modesty gate for stock footage.
    1. Always enforces POLICY_RELIGIOUS_MODESTY_GUARD on tamanina_space (never a blanket animate-beings ban).
    2. Rejects jarring off-topic clips (e.g. indoor cats, pets, nightclubs, fast food, memes) on Quran / contemplative
       tamanina_space scenes unless explicitly requested in the query.
    3. Verifies semantic overlap or contemplative-domain alignment on non-empty clip metadata so tag-spam clips fail closed.
    """
    modesty = check_media_policy(clip_text, channel_id)
    if modesty["blocked"]:
        return {
            "relevant": False,
            "blocked": True,
            "code": modesty["code"],
            "matched_terms": modesty["matched_terms"],
            "reason": "Blocked by POLICY_RELIGIOUS_MODESTY_GUARD",
        }

    cid = str(channel_id or "tamanina_space").strip().lower()
    enforce_contemplative = (cid == "tamanina_space") or bool(is_quran_scene)
    if not enforce_contemplative:
        return {"relevant": True, "blocked": False, "code": None, "matched_terms": [], "reason": "open_channel_policy"}

    q_str = str(query or "").strip().lower()
    c_str = str(clip_text or "").strip()
    if not c_str:
        return {"relevant": True, "blocked": False, "code": None, "matched_terms": [], "reason": "no_metadata_to_reject"}

    # Reject jarring off-topic subjects (e.g., indoor cats on Quran verses) unless explicitly requested in query
    off_matches = []
    for m in OFF_TOPIC_CONTEMPLATIVE_JARRING_RE.finditer(c_str):
        term = m.group(0).strip().lower()
        if term and not re.search(rf"\b{re.escape(term)}\b", q_str, re.IGNORECASE):
            off_matches.append(term)
    if off_matches:
        return {
            "relevant": False,
            "blocked": True,
            "code": "OFF_TOPIC_STOCK_CLIP_REJECTED",
            "matched_terms": sorted(set(off_matches)),
            "reason": f"Jarring off-topic subject on contemplative/Quran scene: {', '.join(sorted(set(off_matches)))}",
        }

    # Reject unrequested baby/child clips when the scene query has no child/family/parenting intent
    # (prevents vague queries like "person waiting winter bokeh" from picking unrelated child videos on Pixabay).
    if not CHILD_QUERY_INTENT_RE.search(q_str):
        child_matches = [m.group(0).strip().lower() for m in UNREQUESTED_CHILD_CLIP_RE.finditer(c_str) if m.group(0).strip()]
        if child_matches:
            return {
                "relevant": False,
                "blocked": True,
                "code": "OFF_TOPIC_STOCK_CLIP_REJECTED",
                "matched_terms": sorted(set(child_matches)),
                "reason": f"Unrequested child/baby stock clip on non-family scene: {', '.join(sorted(set(child_matches)))}",
            }

    # Verify semantic relevance when descriptive clip metadata is available (prevent unrelated tag spam)
    stop_words = {"the", "and", "for", "with", "from", "into", "over", "free", "video", "stock", "clip", "file", "pexels", "pixabay", "mp4", "jpg", "png", "https", "http", "www", "com", "videos"}
    q_tokens = {w for w in re.findall(r"[a-z]{3,}|[\u0600-\u06FF]{2,}", q_str) if w not in stop_words}
    c_tokens = {w for w in re.findall(r"[a-z]{3,}|[\u0600-\u06FF]{2,}", c_str.lower()) if w not in stop_words}
    if len(c_tokens) >= 2:
        has_query_overlap = bool(q_tokens and (q_tokens & c_tokens))
        has_domain_alignment = bool(CONTEMPLATIVE_VISUAL_DOMAIN_RE.search(c_str))
        if not has_query_overlap and not has_domain_alignment:
            return {
                "relevant": False,
                "blocked": True,
                "code": "OFF_TOPIC_STOCK_CLIP_REJECTED",
                "matched_terms": sorted(list(c_tokens))[:6],
                "reason": "Zero query-token overlap and zero contemplative visual domain alignment",
            }

    return {"relevant": True, "blocked": False, "code": None, "matched_terms": [], "reason": "topic_relevant"}


def _http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 20) -> Any:
    hdrs = {"User-Agent": USER_AGENT, **(headers or {})}
    req = urllib.request.Request(url, headers=hdrs, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _download_file(url: str, dest: Path, headers: dict[str, str] | None = None, timeout: int = 60) -> Path:
    hdrs = {"User-Agent": USER_AGENT, **(headers or {})}
    req = urllib.request.Request(url, headers=hdrs, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        dest.write_bytes(resp.read())
    return dest


def search_nasa_videos(query: str, channel_id: str = "tamanina_space", limit: int = 5, *, is_quran_scene: bool = False) -> list[dict[str, Any]]:
    """Keyless public-domain 4K Earth / aurora / nebula / stars footage via NASA Image & Video Library."""
    q_check = check_media_policy(query, channel_id)
    if q_check["blocked"]:
        return []
    safe_q = urllib.parse.quote(str(query or "aurora earth night stars").strip())
    url = f"https://images-api.nasa.gov/search?q={safe_q}&media_type=video&page_size={max(5, limit * 3)}"
    try:
        data = _http_get_json(url, timeout=20)
    except Exception:
        return []
    items = (data.get("collection") or {}).get("items") or []
    results: list[dict[str, Any]] = []
    for item in items:
        meta = ((item.get("data") or [{}])[0]) or {}
        title = str(meta.get("title") or "")
        desc = str(meta.get("description") or "")
        if check_stock_topic_relevance(query, f"{title} {desc}", channel_id=channel_id, is_quran_scene=is_quran_scene)["blocked"]:
            continue
        manifest_href = str(item.get("href") or "").strip()
        if not manifest_href:
            continue
        try:
            assets = _http_get_json(manifest_href, timeout=15)
        except Exception:
            continue
        if not isinstance(assets, list):
            continue
        mp4s = [a for a in assets if isinstance(a, str) and a.lower().endswith(".mp4") and a.startswith("http")]
        if not mp4s:
            continue
        # Prefer medium/mobile/small MP4 for fast CI download while retaining HD clarity
        mp4s.sort(key=lambda u: (0 if "~medium" in u else (1 if "~mobile" in u else (2 if "~orig" in u else 3)), len(u)))
        results.append({
            "source": "nasa_image_video_library",
            "license": "public_domain_nasa",
            "cost_usd": 0.0,
            "media_type": "video",
            "nasa_id": meta.get("nasa_id"),
            "title": title[:160],
            "url": mp4s[0],
        })
        if len(results) >= limit:
            break
    return results


def search_pexels_videos(query: str, channel_id: str = "tamanina_space", limit: int = 4, *, is_quran_scene: bool = False) -> list[dict[str, Any]]:
    """Free 4K Pexels Video API (auto-enabled when PEXELS_API_KEY is present in env/secrets)."""
    api_key = (os.environ.get("PEXELS_API_KEY") or "").strip()
    if not api_key or check_media_policy(query, channel_id)["blocked"]:
        return []
    safe_q = urllib.parse.quote(str(query or "night sky clouds ocean light").strip())
    url = f"https://api.pexels.com/videos/search?query={safe_q}&orientation=portrait&per_page={max(4, limit * 2)}"
    try:
        data = _http_get_json(url, headers={"Authorization": api_key}, timeout=20)
    except Exception:
        return []
    out: list[dict[str, Any]] = []
    for vid in (data.get("videos") or []):
        slug = str(vid.get("url") or "").rstrip("/").split("/")[-1].replace("-", " ")
        meta_txt = f"{slug} {' '.join(str(t) for t in (vid.get('tags') or []))}"
        if check_stock_topic_relevance(query, meta_txt, channel_id=channel_id, is_quran_scene=is_quran_scene)["blocked"]:
            continue
        files = [f for f in (vid.get("video_files") or []) if f.get("file_type") == "video/mp4" and f.get("link")]
        if not files:
            continue
        files.sort(key=lambda f: abs(int(f.get("height") or 0) - 1920))
        out.append({
            "source": "pexels_video_api",
            "license": "pexels_free_commercial",
            "cost_usd": 0.0,
            "media_type": "video",
            "pexels_id": vid.get("id"),
            "title": str(vid.get("url") or "")[:160],
            "url": files[0]["link"],
        })
        if len(out) >= limit:
            break
    return out


def search_pixabay_videos(query: str, channel_id: str = "tamanina_space", limit: int = 4, *, is_quran_scene: bool = False) -> list[dict[str, Any]]:
    """Free 4K Pixabay Video API (auto-enabled when PIXABAY_API_KEY is present in env/secrets)."""
    api_key = (os.environ.get("PIXABAY_API_KEY") or "").strip()
    if not api_key or check_media_policy(query, channel_id)["blocked"]:
        return []
    safe_q = urllib.parse.quote(str(query or "night sky clouds water light").strip())
    url = f"https://pixabay.com/api/videos/?key={urllib.parse.quote(api_key)}&q={safe_q}&per_page={max(4, limit * 2)}&safesearch=true"
    try:
        data = _http_get_json(url, timeout=20)
    except Exception:
        return []
    out: list[dict[str, Any]] = []
    for hit in (data.get("hits") or []):
        tags = str(hit.get("tags") or "")
        if check_stock_topic_relevance(query, tags, channel_id=channel_id, is_quran_scene=is_quran_scene)["blocked"]:
            continue
        vids = hit.get("videos") or {}
        chosen = (vids.get("large") or vids.get("medium") or vids.get("small") or {})
        link = str(chosen.get("url") or "").strip()
        if not link:
            continue
        out.append({
            "source": "pixabay_video_api",
            "license": "pixabay_free_commercial",
            "cost_usd": 0.0,
            "media_type": "video",
            "pixabay_id": hit.get("id"),
            "title": tags[:160],
            "url": link,
        })
        if len(out) >= limit:
            break
    return out


def search_wikimedia_commons_media(query: str, channel_id: str = "tamanina_space", limit: int = 4, *, is_quran_scene: bool = False) -> list[dict[str, Any]]:
    """Keyless public-domain / CC0 media fallback via Wikimedia Commons API."""
    if check_media_policy(query, channel_id)["blocked"]:
        return []
    safe_q = urllib.parse.quote(str(query or "starry sky nebula landscape").strip())
    url = (
        f"https://commons.wikimedia.org/w/api.php?action=query&generator=search"
        f"&gsrsearch={safe_q}&gsrnamespace=6&gsrlimit={max(6, limit * 2)}"
        f"&prop=imageinfo&iiprop=url|mime|extmetadata&format=json"
    )
    try:
        data = _http_get_json(url, timeout=20)
    except Exception:
        return []
    pages = ((data.get("query") or {}).get("pages") or {}).values()
    out: list[dict[str, Any]] = []
    for pg in pages:
        title = str(pg.get("title") or "")
        if check_stock_topic_relevance(query, title, channel_id=channel_id, is_quran_scene=is_quran_scene)["blocked"]:
            continue
        info = ((pg.get("imageinfo") or [{}])[0]) or {}
        mime = str(info.get("mime") or "")
        link = str(info.get("url") or "").strip()
        if not link or not (mime.startswith("image/jpeg") or mime.startswith("image/png") or mime.startswith("video/")):
            continue
        out.append({
            "source": "wikimedia_commons",
            "license": "wikimedia_free_media",
            "cost_usd": 0.0,
            "media_type": "video" if mime.startswith("video/") else "image",
            "title": title[:160],
            "url": link,
        })
        if len(out) >= limit:
            break
    return out


def build_stock_transcode_cmd(
    input_path: str | Path,
    output_mp4: str | Path,
    *,
    duration_sec: float = 5.0,
    channel_id: str = "tamanina_space",
    media_type: str = "video",
) -> list[str]:
    """Build deterministic FFmpeg command scaling stock video/image to 1080x1920 30fps with policy audio strip."""
    policy = get_channel_cinema_policy(channel_id)
    dur = max(1.0, float(duration_sec))
    frames = max(15, int(round(dur * 15)))
    if media_type == "image":
        vf = (
            f"scale=900:1600:force_original_aspect_ratio=increase,crop=900:1600,"
            f"zoompan=z='min(zoom+0.0022,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1080x1920:fps=15,"
            f"fps=30,eq=contrast=1.06:brightness=-0.04:saturation=1.08,vignette=PI/5,format=yuv420p"
        )
        # Single-frame input (NO -loop 1!) so zoompan generates exactly `d={frames}` frames (~2s render) instead of 150*d frames
        cmd = ["ffmpeg", "-y", "-i", str(input_path), "-vf", vf, "-t", f"{dur:.2f}"]
    else:
        vf = (
            "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,"
            "eq=contrast=1.07:brightness=-0.05:saturation=1.08,vignette=PI/5,format=yuv420p"
        )
        cmd = ["ffmpeg", "-y", "-stream_loop", "-1", "-i", str(input_path), "-t", f"{dur:.2f}", "-vf", vf]
    if policy["strip_stock_audio"]:
        cmd.append("-an")
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", str(output_mp4)]
    return cmd


def acquire_free_stock_clip(
    query: str,
    output_mp4: str | Path,
    *,
    duration_sec: float = 5.0,
    channel_id: str = "tamanina_space",
    is_quran_scene: bool = False,
    exclude_urls: set[str] | None = None,
) -> dict[str, Any]:
    """Mode A — Fetch real 4K stock/space footage ($0.00) from Pexels/Pixabay/NASA/Wikimedia & strip audio if policy requires."""
    q_gate = check_media_policy(query, channel_id)
    if q_gate["blocked"]:
        return {"ok": False, "code": q_gate["code"], "matched_terms": q_gate["matched_terms"]}

    blocked_urls = set(exclude_urls or ())
    candidates: list[dict[str, Any]] = []
    candidates.extend(search_pexels_videos(query, channel_id=channel_id, limit=3, is_quran_scene=is_quran_scene))
    candidates.extend(search_pixabay_videos(query, channel_id=channel_id, limit=3, is_quran_scene=is_quran_scene))
    candidates.extend(search_nasa_videos(query, channel_id=channel_id, limit=3, is_quran_scene=is_quran_scene))
    if not candidates:
        candidates.extend(search_nasa_videos("aurora earth stars nebula", channel_id=channel_id, limit=3, is_quran_scene=is_quran_scene))
    if not candidates:
        candidates.extend(search_wikimedia_commons_media(query, channel_id=channel_id, limit=3, is_quran_scene=is_quran_scene))

    out_path = Path(output_mp4)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="omega12_stock_") as tmp:
        for cand in candidates:
            if cand.get("url") in blocked_urls:
                continue
            ext = ".mp4" if cand["media_type"] == "video" else ".jpg"
            raw_file = Path(tmp) / f"raw{ext}"
            try:
                _download_file(cand["url"], raw_file, timeout=45)
                if raw_file.stat().st_size < 10_000:
                    continue
                cmd = build_stock_transcode_cmd(
                    raw_file, out_path, duration_sec=duration_sec, channel_id=channel_id, media_type=cand["media_type"]
                )
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {
                    "ok": True,
                    "mode": "stock_4k",
                    "source": cand["source"],
                    "license": cand["license"],
                    "title": cand["title"],
                    "url": cand["url"],
                    "audio_stripped_an": get_channel_cinema_policy(channel_id)["strip_stock_audio"],
                    "topic_relevance_verified": True,
                    "cost_usd": 0.0,
                    "clip_path": str(out_path),
                }
            except Exception:
                continue
    return {"ok": False, "code": "FREE_STOCK_UNAVAILABLE", "query": query}


def generate_flux_ken_burns_clip(
    prompt: str,
    output_mp4: str | Path,
    *,
    duration_sec: float = 5.0,
    base_url: str = "https://p2media-studio.pages.dev",
    bridge_key: str = "",
    channel_id: str = "tamanina_space",
) -> dict[str, Any]:
    """Mode B — Generate AI cinematic still via Cloudflare Workers AI FLUX (9,000 free neurons/day) + FFmpeg Ken Burns."""
    p_gate = check_media_policy(prompt, channel_id)
    if p_gate["blocked"]:
        return {"ok": False, "code": p_gate["code"], "matched_terms": p_gate["matched_terms"]}
    if not bridge_key:
        return {"ok": False, "code": "STUDIO_BRIDGE_KEY_MISSING"}

    safe_prompt = (
        f"{prompt.strip()}, atmospheric serene cinematic wide shot, volumetric moonlight rays, "
        f"ultra detailed 8k photography, respectful modest cinematic framing, no uncovered women, no immodest attire, no text"
        if get_channel_cinema_policy(channel_id)["religious_modesty_guard"]
        else prompt.strip()
    )
    payload = {
        "channel_id": channel_id,
        "director_shot": {
            "location_prompt_en": safe_prompt,
            "lighting": "volumetric twilight cinematic lighting",
            "camera_angle": "slow cinematic dolly wide shot",
            "mood": "serene majestic contemplation",
        },
        "width": 768,
        "height": 1344,
    }
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/scene-image",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {bridge_key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return {"ok": False, "code": f"FLUX_REQUEST_FAILED:{type(exc).__name__}"}

    data_uri = str(data.get("image_data_uri") or data.get("image_base64") or "").strip()
    if not data_uri:
        return {"ok": False, "code": "FLUX_EMPTY_IMAGE", "detail": str(data.get("error") or data.get("code") or "")[:120]}
    b64_part = data_uri.split(",", 1)[1] if "," in data_uri else data_uri
    out_path = Path(output_mp4)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="omega12_flux_") as tmp:
        img_path = Path(tmp) / "flux_still.png"
        img_path.write_bytes(base64.b64decode(b64_part))
        cmd = build_stock_transcode_cmd(
            img_path, out_path, duration_sec=duration_sec, channel_id=channel_id, media_type="image"
        )
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {
        "ok": True,
        "mode": "flux_ken_burns",
        "source": "cloudflare_workers_ai_flux_free",
        "model": data.get("model") or "@cf/black-forest-labs/flux-1-schnell",
        "neurons_used": data.get("neurons_used"),
        "audio_stripped_an": get_channel_cinema_policy(channel_id)["strip_stock_audio"],
        "cost_usd": 0.0,
        "clip_path": str(out_path),
    }


def build_hybrid_xfade_filtergraph(
    scene_durations: list[float],
    transitions: list[str] | None = None,
    xfade_sec: float = 0.5,
) -> tuple[str, str]:
    """Build FFmpeg filter_complex string chaining N video clips with smooth xfade transitions + unified color grading."""
    n = len(scene_durations)
    if n <= 0:
        raise ValueError("AT_LEAST_ONE_SCENE_REQUIRED")
    if n == 1:
        return "[0:v]fps=30,format=yuv420p[vout]", "[vout]"
    allowed = {"fade", "dissolve", "smoothleft", "smoothright", "circleopen", "fadeblack"}
    trans = [t if t in allowed else "fade" for t in (transitions or [])]
    parts: list[str] = []
    for i in range(n):
        parts.append(f"[{i}:v]settb=AVTB,fps=30,format=yuv420p[v{i}]")
    prev = "[v0]"
    offset = float(scene_durations[0]) - xfade_sec
    for i in range(1, n):
        tname = trans[i - 1] if i - 1 < len(trans) else "fade"
        out_lbl = "[vxf]" if i == n - 1 else f"[x{i}]"
        parts.append(
            f"{prev}[v{i}]xfade=transition={tname}:duration={xfade_sec:.2f}:offset={max(0.1, offset):.2f}{out_lbl}"
        )
        prev = out_lbl
        offset += float(scene_durations[i]) - xfade_sec
    parts.append("[vxf]eq=contrast=1.04:brightness=0.0:saturation=1.06,format=yuv420p[vout]")
    return ";".join(parts), "[vout]"


def compose_hybrid_multiscene_video(
    scene_clips: list[dict[str, Any]],
    output_mp4: str | Path,
    *,
    audio_path: str | Path | None = None,
    channel_id: str = "tamanina_space",
    xfade_sec: float = 0.5,
) -> dict[str, Any]:
    """Mode D — Stitch multi-mode scenes (Stock 4K + FLUX Ken Burns + Generative Canvas) with xfade + channel audio policy."""
    if not scene_clips:
        raise ValueError("NO_SCENE_CLIPS_PROVIDED")
    policy = get_channel_cinema_policy(channel_id)
    durations = [float(c.get("duration_sec") or 5.0) for c in scene_clips]
    transitions = [str(c.get("transition") or "fade") for c in scene_clips[1:]]
    fgraph, out_lbl = build_hybrid_xfade_filtergraph(durations, transitions, xfade_sec=xfade_sec)

    cmd = ["ffmpeg", "-y"]
    for c in scene_clips:
        cmd += ["-i", str(c["clip_path"])]
    audio_idx = None
    if audio_path and Path(audio_path).exists():
        audio_idx = len(scene_clips)
        cmd += ["-i", str(audio_path)]

    cmd += ["-filter_complex", fgraph, "-map", out_lbl]
    if audio_idx is not None:
        cmd += ["-map", f"{audio_idx}:a", "-c:a", "copy", "-shortest"]
    elif policy["strip_stock_audio"]:
        cmd.append("-an")
    cmd += [
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {
        "ok": True,
        "output_mp4": str(output_mp4),
        "modes_used": [c.get("mode") for c in scene_clips],
        "sources_used": [c.get("source") for c in scene_clips],
        "xfade_sec": xfade_sec,
        "audio_stripped_from_stock": policy["strip_stock_audio"],
        "cost_usd": 0.0,
    }
