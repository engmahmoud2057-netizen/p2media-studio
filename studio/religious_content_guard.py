"""
P2Media Studio — Phase 4 Religious Content Verification & Safety Guard

Hard Theological, Licensing & Editorial Invariants:
  1. Verified Quran & Hadith sources ONLY (official `api.alquran.cloud` Uthmani script + exact Surah:Ayah reference).
  2. NEVER synthesize Quran recitation via ordinary TTS (Gemini TTS, Edge TTS, etc.) — strictly requires
     verified human reciter audio (`VERIFIED_HUMAN_RECITER_AUDIO_ONLY`, e.g., Mishary Alafasy `ar.alafasy`).
  3. Automatically detects disputed fiqh/legal rulings (`حلال/حرام/فتوى/طلاق/ميراث/ربا/خلاف فقهي...`)
     and blocks autonomous publishing until specialist scholar review (`SPECIALIST_SCHOLAR_REVIEW_REQUIRED`).
  4. Enforces channel-specific music (`music_allowed: false`) and illustration (`illustrations_allowed: false`)
     restrictions — blocking background music and human/animal illustrations in favor of pure Islamic geometric art.
"""

from __future__ import annotations

import json
import re
import urllib.request
from dataclasses import dataclass
from typing import Any

OFFICIAL_QURAN_API_HOST = "api.alquran.cloud"
ARABIC_TASHKEEL_RE = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")


def _normalize_arabic_scan(text: str) -> str:
    cleaned = ARABIC_TASHKEEL_RE.sub("", str(text or ""))
    cleaned = re.sub(r"[أإآٱ]", "ا", cleaned)
    cleaned = cleaned.replace("ى", "ي")
    return cleaned


DISPUTED_FIQH_PATTERNS = re.compile(
    r"(?:(?<![\u0621-\u064A])(?:(?:[وفبلك])?ال|[وفبل])?(?:"
    r"فتوي|حكم\s+شرعي|حلال\s+ام\s+حرام|حرام\s+ام\s+حلال|يجوز\s+ام\s+لا\s+يجوز|"
    r"طلاق|ميراث|ربا|قرض\s+بنكي|فوائد\s+البنوك|خلاف\s+فقهي|بدعة|بدعه|تكفير|مكروه|واجب\s+شرعا|"
    r"مذهب\s+ضد|طائفي|ابراج|تنجيم|قراءة\s+الفنجان|سحر\s+وجلب"
    r")(?![\u0621-\u064A])|"
    r"\b(?:fatwa|fiqh\s+ruling|halal\s+or\s+haram|divorce\s+ruling|inheritance\s+ruling|astrology|horoscope)\b)",
    re.I,
)

HADITH_ATTRIBUTION_RE = re.compile(
    r"(?<![\u0621-\u064A])(?:[وفبل])?(?:"
    r"قال\s+رسول\s+الله|قال\s+النبي|عن\s+النبي|(?:ال)?حديث\s+(?:ال)?(?:شريف|نبوي|صحيح|حسن|ضعيف|قدسي)|"
    r"رواه\s+(?:البخاري|مسلم|الترمذي|ابو\s+داود|النسائي|ابن\s+ماجه|احمد)"
    r")(?![\u0621-\u064A])",
    re.I,
)

CREATURE_PROMPT_RE = re.compile(
    r"(?:\b(?:person|persons|people|human|humans|man|men|woman|women|child|children|boy|boys|girl|girls|"
    r"baby|babies|mother|mothers|father|fathers|traveler|travelers|shepherd|shepherds|fisherman|fishermen|knight|knights|"
    r"face|faces|portrait|portraits|hand|hands|silhouette|silhouettes|figure|figures|"
    r"pilgrim|pilgrims|worshipper|worshippers|sheikh|sheikhs|body|bodies|eye|eyes|"
    r"animal|animals|cat|cats|dog|dogs|bird|birds|dove|doves|eagle|eagles|horse|horses|stallion|sheep|"
    r"camel|camels|deer|lion|lions|wolf|wolves|"
    r"creature|creatures|angel|angels|prophet|prophets|character|characters)\b|"
    r"(?<![\u0621-\u064A])(?:[وفبلك]?ال|[وفبل])?(?:رجل|امراة|امراه|طفل|اطفال|انسان|اشخاص|بشر|وجه|وجوه|يد|ايدي|حيوان|حيوانات|قط|قطة|قطه|كلب|طائر|طيور|حمامة|حصان|جمل|اسد|مخلوق|مخلوقات|كائنات\s+حية|ذوات\s+ارواح)(?![\u0621-\u064A]))",
    re.I,
)

_NEG_PREFIX = r"(?:\b(?:strictly|explicitly|completely|absolutely)\s+)?\b(?:no|without|zero|never|avoid|excluding|free\s+of|devoid\s+of|in\s+the\s+absence\s+of|not\s+showing|not\s+depicting)\s+"
_NEG_NOUN_MOD = r"(?:any\s+|depictions?\s+of\s+|images?\s+of\s+|imagery\s+of\s+|illustrations?\s+of\s+|drawings?\s+of\s+|photos?\s+of\s+|pictures?\s+of\s+|renderings?\s+of\s+|portraits?\s+of\s+|figures?\s+of\s+|visuals?\s+of\s+|representations?\s+of\s+)?"
_NEG_ADJ = r"(?:living\s+|human\s+|animal\s+|creature\s+|animate\s+|sacred\s+|symbolic\s+|religious\s+|cartoon\s+)*"
_NEG_TARGET = (
    r"(?:humans?|people|persons?|men|man|women|woman|children|child|boys?|girls?|faces?|portraits?|hands?|silhouettes?|figures?|bodies|body|eyes?|"
    r"pilgrims?|worshippers?|sheikhs?|animals?|cats?|dogs?|birds?|doves?|eagles?|horses?|camels?|deer|lions?|wolves|wolf|"
    r"creatures?|beings?|characters?|angels?|prophets?|personalities?|illustrations?|depictions?|forms?)"
)
# Action/scene lookahead: a creature noun followed by a positive action/preposition (e.g. "man standing", "cat sitting", "eagle soaring")
# MUST NEVER be absorbed into a preceding negation clause!
_NOT_POSITIVE_ACTION = r"(?!\s+(?:standing|praying|walking|running|sitting|flying|soaring|holding|reading|smiling|looking|talking|weeping|crying|kneeling|bowing|wearing|playing|swimming|sleeping|in\b|on\b|at\b|under\b|near\b|with\b|of\s+a\b))"

NEGATED_CREATURE_CLAUSE_RE = re.compile(
    _NEG_PREFIX + _NEG_NOUN_MOD + _NEG_ADJ + _NEG_TARGET + _NOT_POSITIVE_ACTION
    + r"(?:\s*(?:,\s*(?:(?:and|or)\s+)?(?:(?:no|without|zero|never|avoid|excluding|free\s+of|devoid\s+of|not\s+showing|not\s+depicting)\s+)?|(?:and|or)\s+(?:(?:no|without)\s+)?)"
    + _NEG_NOUN_MOD + _NEG_ADJ + _NEG_TARGET + _NOT_POSITIVE_ACTION + r")*",
    re.I,
)

CANONICAL_SURAH_NAME_SAFE_RE = re.compile(r"سورة\s+الطلاق")
VALID_RECITER_RE = re.compile(r"^[a-z0-9._-]{3,40}$", re.I)
ALLOWED_QURAN_AUDIO_RE = re.compile(r"^(?:verified_human_reciter_audio_only|ar\.[a-z0-9._-]{3,32})$", re.I)


def assert_flux_scenic_prompt_safe(prompt_en: str, illustrations_allowed: bool = False) -> str:
    """Validates/sanitizes AI scenic prompts for non-Zozo channels: when illustrations_allowed=False,
    strictly forbids positive living-creature depictions across the ENTIRE prompt (ignoring only
    explicit negative compliance clauses like 'no humans, no animals') and appends explicit scenic lock."""
    raw_full = str(prompt_en or "").strip()
    if not raw_full:
        raw_full = "serene golden sunrise over misty mountains and quiet sea, atmospheric cinematic photography"
    if not illustrations_allowed:
        positive_only = NEGATED_CREATURE_CLAUSE_RE.sub(" ", raw_full)
        if CREATURE_PROMPT_RE.search(positive_only):
            raise ValueError(
                "CHANNEL_ILLUSTRATION_RESTRICTION_VIOLATION: living-creature token detected in FLUX prompt while illustrations_allowed=false"
            )
        clean = raw_full[:360]
        return f"{clean}, pure serene landscape and architecture only, strictly NO humans, NO faces, NO animals, NO birds, NO living creatures, clean textless cinematic art"
    return raw_full[:360]


_MODESTY_NEG_RE = re.compile(
    r"(?:no|zero|without|never|avoid|forbid(?:den)?|exclude|free\s+of)\s+(?:any\s+)?(?:uncovered\s+(?:women|woman|girls|girl|female|hair)|unveiled\s+(?:women|woman|girls|girl)|immodest\s+(?:imagery|attire|clothing|outfit|dress|women|woman)|revealing\s+(?:attire|clothing|outfit|dress)|nudity|bikini|swimwear|lingerie|nsfw)"
    r"|(?:بدون|بلا|دون|صفر|لا\s*يوجد|عدم\s*وجود|ممنوع|تجنب|خال(?:ٍ|ي|ياً|يا)?\s*من)\s+(?:أي\s+)?(?:نساء\s+غير\s+محجبات|امرأة\s+غير\s+محجبة|تبرج|متبرجة|متبرجات|سافرة|صور\s+غير\s+محتشمة|ملابس\s+كاشفة|شعر\s+مكشوف)",
    re.I,
)
_IMMODEST_BLOCK_RE = re.compile(
    r"\b(?:bikini|swimsuit|swimwear|lingerie|underwear|bra|panties|nude|naked|topless|nsfw|sexy|sensual|seductive|provocative|scantily\s+clad|revealing\s+(?:dress|outfit|clothes|attire|clothing)|cleavage|miniskirt|mini\s+skirt|crop\s+top|tank\s+top|backless|strapless|tight\s+dress|immodest|boudoir|pin[- ]?up|erotic|glamour\s+model)\b"
    r"|\b(?:without\s+(?:a\s+)?hijab|no\s+hijab|uncovered\s+(?:woman|women|girl|girls|female|hair)|unveiled(?:\s+(?:woman|women|girl|girls|female))?|showing\s+hair|bare\s+hair|(?:woman|women|girl|girls|female|lady|bride|model)\s+(?:with\s+)?(?:flowing|long|loose|wavy|curly|blonde|brunette|uncovered|bare)\s+hair|(?:blonde|brunette|long|flowing|wavy|curly|loose)\s+hair\s+(?:woman|women|girl|girls|female|lady|model))\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:تبرج|متبرجة|متبرجات|سافرة|سافرات|غير\s+محتشمة|ملابس\s+كاشفة|ملابس\s+عارية|عارية|عري|بيكيني|مايوه|ملابس\s+داخلية|مكشوفة\s+الشعر|كاشفة\s+الشعر|شعرها\s+مكشوف|بدون\s+حجاب|بلا\s+حجاب|غير\s+محجبة|غير\s+محجبات|إغراء|مفاتن)(?![\u0600-\u06FF])",
    re.I,
)
_FEMALE_SUBJ_RE = re.compile(
    r"\b(?:woman|women|girl|girls|female|lady|ladies|actress|bride|fashion\s+model)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:امرأة|امراة|نساء|فتاة|فتيات|بنت|بنات|سيدة|سيدات|عارضة\s+أزياء)(?![\u0600-\u06FF])",
    re.I,
)
_MODEST_HIJAB_RE = re.compile(
    r"\b(?:hijab|hijabi|niqab|abaya|headscarf|veiled|modestly\s+covered|fully\s+covered)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:محجبة|محجبات|منتقبة|حجاب|عباءة\s+محتشمة|محتشمة)(?![\u0600-\u06FF])",
    re.I,
)


def assert_tamanina_modesty_prompt_safe(prompt_en: str, channel_id: str = "tamanina_space") -> str:
    """Production Founder policy `POLICY_RELIGIOUS_MODESTY_GUARD` for `tamanina_space`:
    ALLOWS normal cinematic scenes (men, people, silhouettes, birds, animals, nature);
    BLOCKS ONLY immodest imagery or uncovered women/girls showing hair."""
    raw_full = str(prompt_en or "").strip()
    if not raw_full:
        raw_full = "serene golden sunrise over misty mountains and quiet sea, atmospheric cinematic photography"
    if str(channel_id or "").strip().lower() == "tamanina_space":
        cleaned = _MODESTY_NEG_RE.sub(" ", raw_full)
        if _IMMODEST_BLOCK_RE.search(cleaned):
            raise ValueError("POLICY_RELIGIOUS_MODESTY_GUARD: immodest or uncovered-woman imagery detected")
        if _FEMALE_SUBJ_RE.search(cleaned) and not _MODEST_HIJAB_RE.search(cleaned):
            raise ValueError("POLICY_RELIGIOUS_MODESTY_GUARD: unqualified/uncovered female depiction detected")
        return f"{raw_full[:360]}, respectful modest cinematic photography, no uncovered women, no immodest attire, clean textless art"
    return raw_full[:360]

FORBIDDEN_QURAN_TTS_ENGINES = frozenset({
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "edge-tts",
    "voicetut",
    "elevenlabs",
    "ordinary_tts",
})


@dataclass
class VerifiedQuranVerse:
    surah_number: int
    ayah_number: int
    surah_name_ar: str
    surah_name_en: str
    exact_uthmani_text_ar: str
    reference_citation: str
    source_api: str
    reciter_edition: str
    verified_reciter_audio_url: str


def fetch_verified_quran_verse(surah: int, ayah: int, reciter: str = "ar.alafasy") -> VerifiedQuranVerse:
    """Fetches exact Uthmani Quran text AND verified human reciter audio URL from official api.alquran.cloud."""
    s_num, a_num = int(surah), int(ayah)
    if not (1 <= s_num <= 114 and 1 <= a_num <= 286):
        raise ValueError(f"INVALID_QURAN_REF:{s_num}:{a_num}")
    clean_reciter = str(reciter or "ar.alafasy").strip()
    if clean_reciter not in ("ar.alafasy", "ar.husary", "ar.minshawi"):
        raise ValueError(f"INVALID_RECITER_EDITION:{clean_reciter}")
    url = f"https://{OFFICIAL_QURAN_API_HOST}/v1/ayah/{s_num}:{a_num}/editions/quran-uthmani,{clean_reciter}"
    req = urllib.request.Request(url, headers={"User-Agent": "P2Media-ReligiousGuard/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("code") != 200 or not isinstance(payload.get("data"), list) or len(payload["data"]) < 2:
        raise RuntimeError(f"QURAN_SOURCE_UNAVAILABLE: official API failed for {surah}:{ayah}")
    text_ed = payload["data"][0]
    audio_ed = payload["data"][1]
    for edition, expected in ((text_ed, "quran-uthmani"), (audio_ed, clean_reciter)):
        if ((edition.get("edition") or {}).get("identifier") != expected
                or (edition.get("surah") or {}).get("number") != s_num or edition.get("numberInSurah") != a_num):
            raise RuntimeError("QURAN_SOURCE_MISMATCH")
    surah_obj = text_ed.get("surah") or {}
    exact_text = str(text_ed.get("text") or "").strip()
    audio_url = str(audio_ed.get("audio") or "").strip()
    if not exact_text or not audio_url.startswith("https://"):
        raise RuntimeError("QURAN_VERIFICATION_INCOMPLETE: missing exact text or verified reciter audio")
    surah_ar = str(surah_obj.get("name") or f"سورة {surah}")
    return VerifiedQuranVerse(
        surah_number=int(surah),
        ayah_number=int(ayah),
        surah_name_ar=surah_ar,
        surah_name_en=str(surah_obj.get("englishName") or ""),
        exact_uthmani_text_ar=exact_text,
        reference_citation=f"{surah_ar} — آية {ayah} ({surah}:{ayah})",
        source_api=url,
        reciter_edition=reciter,
        verified_reciter_audio_url=audio_url,
    )


def assert_quran_audio_policy(segment_type: str, audio_engine: str) -> None:
    """Hard invariant: NEVER allow ordinary TTS for Quran recitation (strict allowlist)."""
    if str(segment_type or "").lower() == "quran_recitation":
        eng = str(audio_engine or "").lower().strip()
        if not eng or eng in FORBIDDEN_QURAN_TTS_ENGINES or "tts" in eng or not ALLOWED_QURAN_AUDIO_RE.match(eng):
            raise ValueError(
                f"QURAN_TTS_FORBIDDEN: audio engine '{audio_engine}' is not on the verified human reciter allowlist. "
                "Use VERIFIED_HUMAN_RECITER_AUDIO_ONLY."
            )


def audit_religious_content(
    *,
    script_text_ar: str,
    channel_constitution: dict[str, Any] | None = None,
    has_quran_segment: bool = False,
    quran_audio_engine: str = "VERIFIED_HUMAN_RECITER_AUDIO_ONLY",
    quran_reference: str = "",
    hadith_reference: str = "",
    includes_music: bool = False,
    includes_creature_illustrations: bool = False,
) -> dict[str, Any]:
    """Audits religious content against exact source preservation, reciter policy, disputed rulings & channel rules."""
    const = channel_constitution or {}
    music_allowed = bool(const.get("music_allowed", False))
    illustrations_allowed = bool(const.get("illustrations_allowed", False))

    issues: list[str] = []
    requires_specialist_review = False

    if has_quran_segment:
        try:
            assert_quran_audio_policy("quran_recitation", quran_audio_engine)
        except ValueError as exc:
            issues.append(str(exc))
        if not str(quran_reference or "").strip():
            issues.append("QURAN_REFERENCE_MISSING: exact Surah:Ayah citation is mandatory.")

    norm_script = _normalize_arabic_scan(script_text_ar or "")
    if HADITH_ATTRIBUTION_RE.search(norm_script) and not str(hadith_reference or "").strip():
        issues.append("HADITH_REFERENCE_MISSING: verified collection, book/number, and grading required.")

    fiqh_scan_text = CANONICAL_SURAH_NAME_SAFE_RE.sub(" ", norm_script)
    if DISPUTED_FIQH_PATTERNS.search(fiqh_scan_text):
        requires_specialist_review = True
        issues.append("SPECIALIST_SCHOLAR_REVIEW_REQUIRED: detected fiqh/disputed religious ruling topic — autonomous publishing blocked.")

    if includes_music and not music_allowed:
        issues.append("CHANNEL_MUSIC_RESTRICTION_VIOLATION: channel constitution sets music_allowed=false.")

    if includes_creature_illustrations and not illustrations_allowed:
        issues.append("CHANNEL_ILLUSTRATION_RESTRICTION_VIOLATION: channel constitution forbids creature illustrations; use Islamic geometric patterns.")

    can_publish = (len(issues) == 0) and (not requires_specialist_review)
    return {
        "can_autonomous_publish": can_publish,
        "requires_specialist_review": requires_specialist_review,
        "music_allowed": music_allowed,
        "illustrations_allowed": illustrations_allowed,
        "issues": issues,
        "verdict": "APPROVED_VERIFIED_RELIGIOUS" if can_publish else ("SPECIALIST_REVIEW_REQUIRED" if requires_specialist_review else "BLOCKED_RELIGIOUS_POLICY"),
    }
